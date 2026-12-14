import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as tar from 'tar';
import { EJSON } from 'bson';
import mongoose from 'mongoose';
import BackupRun from '../models/BackupRun.js';
import { getSetting, setSetting } from './settingsService.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';
import { getClinicTimezone } from '../utils/clock.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAGIC_HEADER = Buffer.from('CLBK1', 'ascii'); // 5 bytes
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;

let activeChild = null;
let startingBackup = false;

export function getBackupDir() {
  return path.resolve(process.env.BACKUP_DIR || path.resolve(__dirname, '..', 'backups'));
}

export function getUploadsDir() {
  return path.resolve(process.env.UPLOADS_DIR || path.resolve(__dirname, '..', 'uploads'));
}

export function formatClinicTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: getClinicTimezone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hh = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}_${hh}-${map.minute}`;
}

export function sanitizeErrorMessage(err) {
  const msg = String(err?.message || err || 'Unknown error');
  return msg
    .replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, '[MONGO_URI]')
    .replace(/(passphrase|password|secret|token)=[^\s&]+/gi, '$1=[REDACTED]')
    .slice(0, 500);
}

function isSubPath(child, parent) {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function validateExtraDir(extraDir) {
  if (!extraDir || !String(extraDir).trim()) return { valid: true, resolved: '' };
  const raw = String(extraDir).trim();
  if (!path.isAbsolute(raw)) {
    return { valid: false, message: 'مسار النسخة الخارجية يجب أن يكون مسارًا مطلقًا' };
  }
  const resolved = path.resolve(raw);
  const uploadsDir = getUploadsDir();
  const backupDir = getBackupDir();

  if (resolved === uploadsDir || isSubPath(resolved, uploadsDir)) {
    return { valid: false, message: 'لا يمكن وضع النسخة الخارجية داخل مجلد المرفقات' };
  }
  if (resolved === backupDir || isSubPath(resolved, backupDir) || isSubPath(backupDir, resolved)) {
    return { valid: false, message: 'مسار النسخة الخارجية يجب أن يكون مستقلًا عن مجلد النسخ الأساسي' };
  }
  return { valid: true, resolved };
}

export async function testExtraDirAccess(extraDir) {
  const check = validateExtraDir(extraDir);
  if (!check.valid) throw new ApiError(400, check.message);
  if (!check.resolved) return { ok: true, message: 'لم يتم تحديد مجلد خارجي' };

  try {
    await fsp.mkdir(check.resolved, { recursive: true });
    const testFile = path.join(check.resolved, `.clinic-backup-test-${Date.now()}`);
    await fsp.writeFile(testFile, 'ok', 'utf8');
    await fsp.unlink(testFile);
    return { ok: true, message: 'المجلد الخارجي متاح وقابل للكتابة' };
  } catch (err) {
    return { ok: false, message: `تعذر الوصول للمجلد الخارجي: ${sanitizeErrorMessage(err)}` };
  }
}

export async function getBackupConfig() {
  const existing = await getSetting('backup.config');
  if (existing) return existing;

  const envTimes = (process.env.BACKUP_TIMES || '22:00')
    .split(',')
    .map((t) => t.trim())
    .filter((t) => /^\d{2}:\d{2}$/.test(t));

  const defaults = {
    enabled: true,
    times: envTimes.length ? envTimes.slice(0, 4) : ['22:00'],
    retention: { daily: 14, weekly: 8, monthly: 6 },
    encrypt: false,
    extraDir: '',
    includeDisplayMedia: false,
  };
  await setSetting('backup.config', defaults, null);
  return defaults;
}

export async function updateBackupConfig(patch, actorId) {
  const current = await getBackupConfig();
  const next = {
    ...current,
    ...patch,
    retention: {
      ...(current.retention || { daily: 14, weekly: 8, monthly: 6 }),
      ...(patch.retention || {}),
    },
  };

  if (next.encrypt && !process.env.BACKUP_PASSPHRASE) {
    throw new ApiError(400, 'لا يمكن تفعيل التشفير لأن متغير البيئة BACKUP_PASSPHRASE غير مضبوط');
  }

  const extraCheck = validateExtraDir(next.extraDir);
  if (!extraCheck.valid) {
    throw new ApiError(400, extraCheck.message);
  }
  next.extraDir = extraCheck.resolved;

  if (next.extraDir) {
    const access = await testExtraDirAccess(next.extraDir);
    if (!access.ok) {
      throw new ApiError(400, access.message);
    }
  }

  await setSetting('backup.config', next, actorId);
  await audit(actorId ? { _id: actorId } : null, 'BACKUP_CONFIG_UPDATED', 'Setting', null, {
    enabled: next.enabled,
    times: next.times,
    retention: next.retention,
    encrypt: next.encrypt,
    hasExtraDir: Boolean(next.extraDir),
  });
  return next;
}

export async function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function copyDirWithHashes(src, dest, baseRel, fileMap, excludeDirs = new Set()) {
  let fileCount = 0;
  let totalBytes = 0;
  if (!fs.existsSync(src)) return { fileCount, totalBytes };
  await fsp.mkdir(dest, { recursive: true });
  const entries = await fsp.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && excludeDirs.has(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    const relPath = path.posix.join(baseRel, entry.name);
    if (entry.isDirectory()) {
      const sub = await copyDirWithHashes(srcPath, destPath, relPath, fileMap, excludeDirs);
      fileCount += sub.fileCount;
      totalBytes += sub.totalBytes;
    } else if (entry.isFile()) {
      await fsp.copyFile(srcPath, destPath);
      const stat = await fsp.stat(destPath);
      const sha256 = await sha256File(destPath);
      fileMap[relPath] = { sizeBytes: stat.size, sha256 };
      fileCount += 1;
      totalBytes += stat.size;
    }
  }
  return { fileCount, totalBytes };
}

async function encryptFileStream(srcPath, destPath, passphrase) {
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    out.on('error', reject);
    out.write(MAGIC_HEADER);
    out.write(salt);
    out.write(iv);

    const inp = fs.createReadStream(srcPath);
    inp.on('error', reject);
    inp.on('data', (chunk) => {
      const enc = cipher.update(chunk);
      if (enc.length) out.write(enc);
    });
    inp.on('end', () => {
      try {
        const final = cipher.final();
        if (final.length) out.write(final);
        const tag = cipher.getAuthTag();
        out.write(tag);
        out.end(resolve);
      } catch (e) {
        reject(e);
      }
    });
  });
}

export async function decryptFileStream(srcPath, destPath, passphrase) {
  if (!passphrase) {
    throw new Error('كلمة سر التشفير (BACKUP_PASSPHRASE) مطلوبة لفك تشفير النسخة');
  }
  const stat = await fsp.stat(srcPath);
  const headerLen = MAGIC_HEADER.length + SALT_LEN + IV_LEN;
  if (stat.size < headerLen + TAG_LEN) {
    throw new Error('ملف النسخة المشفر تالف أو غير مكتمل');
  }

  const fd = await fsp.open(srcPath, 'r');
  try {
    const headerBuf = Buffer.alloc(headerLen);
    await fd.read(headerBuf, 0, headerLen, 0);
    const magic = headerBuf.subarray(0, MAGIC_HEADER.length);
    if (!magic.equals(MAGIC_HEADER)) {
      throw new Error('صيغة الملف المشفر غير صالحة (ترويسة CLBK1 مفقودة)');
    }
    const salt = headerBuf.subarray(MAGIC_HEADER.length, MAGIC_HEADER.length + SALT_LEN);
    const iv = headerBuf.subarray(MAGIC_HEADER.length + SALT_LEN);

    const tagBuf = Buffer.alloc(TAG_LEN);
    await fd.read(tagBuf, 0, TAG_LEN, stat.size - TAG_LEN);

    const key = crypto.scryptSync(passphrase, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tagBuf);

    const cipherEnd = stat.size - TAG_LEN - 1;
    await new Promise((resolve, reject) => {
      const out = fs.createWriteStream(destPath);
      out.on('error', reject);
      if (cipherEnd < headerLen) {
        try {
          const final = decipher.final();
          if (final.length) out.write(final);
          out.end(resolve);
        } catch (e) {
          reject(new Error('فشل التحقق من كلمة السر أو سلامة الملف المشفر (GCM auth failed)'));
        }
        return;
      }
      const inp = fs.createReadStream(srcPath, { start: headerLen, end: cipherEnd });
      inp.on('error', reject);
      inp.on('data', (chunk) => {
        const dec = decipher.update(chunk);
        if (dec.length) out.write(dec);
      });
      inp.on('end', () => {
        try {
          const final = decipher.final();
          if (final.length) out.write(final);
          out.end(resolve);
        } catch {
          reject(new Error('فشل التحقق من كلمة السر أو سلامة الملف المشفر (GCM auth failed)'));
        }
      });
    });
  } finally {
    await fd.close();
  }
}

export async function verifyBackupArchive(archivePath, passphrase = process.env.BACKUP_PASSPHRASE, liveDb = null) {
  if (!fs.existsSync(archivePath)) {
    throw new Error(`ملف النسخة غير موجود: ${path.basename(archivePath)}`);
  }

  const actualSha = await sha256File(archivePath);
  const metaPath = `${archivePath}.meta.json`;
  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(await fsp.readFile(metaPath, 'utf8'));
    if (meta.sha256 && meta.sha256 !== actualSha) {
      throw new Error('عدم تطابق sha256 للأرشيف مع ملف .meta.json');
    }
  }

  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'clinic-verify-'));
  try {
    let tarPath = archivePath;
    if (archivePath.endsWith('.enc')) {
      tarPath = path.join(tempDir, 'decrypted.tar.gz');
      await decryptFileStream(archivePath, tarPath, passphrase);
    }

    const extractDir = path.join(tempDir, 'extracted');
    await fsp.mkdir(extractDir, { recursive: true });
    await tar.x({ file: tarPath, cwd: extractDir });

    const manifestPath = path.join(extractDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      throw new Error('ملف manifest.json مفقود داخل الأرشيف');
    }
    const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));

    for (const [colName, expectedCount] of Object.entries(manifest.collections || {})) {
      const jsonlPath = path.join(extractDir, `${colName}.jsonl`);
      if (!fs.existsSync(jsonlPath)) {
        throw new Error(`ملف المجموعة مفقود داخل الأرشيف: ${colName}.jsonl`);
      }
      let lineCount = 0;
      const rl = readline.createInterface({
        input: fs.createReadStream(jsonlPath, { encoding: 'utf8' }),
        crlfDelay: Infinity,
      });
      for await (const line of rl) {
        if (!line.trim()) continue;
        EJSON.parse(line);
        lineCount += 1;
      }
      if (lineCount !== expectedCount) {
        throw new Error(`عدم تطابق عدد السجلات في ${colName}: متوقع ${expectedCount}، الفعلي ${lineCount}`);
      }
    }

    for (const [relPath, info] of Object.entries(manifest.files || {})) {
      const target = path.join(extractDir, relPath);
      if (!fs.existsSync(target)) {
        throw new Error(`ملف مرفق مفقود داخل الأرشيف: ${relPath}`);
      }
      const fileSha = await sha256File(target);
      if (fileSha !== info.sha256) {
        throw new Error(`عدم تطابق sha256 للملف: ${relPath}`);
      }
    }

    const countDiffs = {};
    if (liveDb) {
      for (const [colName, backedCount] of Object.entries(manifest.collections || {})) {
        const liveCount = await liveDb.collection(colName).countDocuments();
        if (liveCount !== backedCount) {
          countDiffs[colName] = { backedUp: backedCount, live: liveCount };
        }
      }
    }

    return {
      ok: true,
      sha256: actualSha,
      manifest,
      countDiffs,
    };
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
  }
}

export function getClinicDateKey(date, timeZone = getClinicTimezone()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function getIsoWeekKey(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function selectBackupsToPrune(runs, retention = { daily: 14, weekly: 8, monthly: 6 }) {
  const okRuns = [...runs]
    .filter((r) => r.status === 'OK' && r.fileName)
    .sort((a, b) => new Date(b.finishedAt || b.startedAt) - new Date(a.finishedAt || a.startedAt));

  if (okRuns.length <= 1) return [];

  const keepIds = new Set();
  // Always keep the latest verified backup
  keepIds.add(String(okRuns[0]._id || okRuns[0].fileName));

  const dailyKept = new Set();
  const weeklyKept = new Set();
  const monthlyKept = new Set();

  for (const run of okRuns) {
    const dt = new Date(run.finishedAt || run.startedAt);
    const dayKey = getClinicDateKey(dt);
    const weekKey = getIsoWeekKey(dayKey);
    const monthKey = dayKey.slice(0, 7);
    const id = String(run._id || run.fileName);

    if (!dailyKept.has(dayKey) && dailyKept.size < (retention.daily ?? 14)) {
      dailyKept.add(dayKey);
      keepIds.add(id);
    }
    if (!weeklyKept.has(weekKey) && weeklyKept.size < (retention.weekly ?? 8)) {
      weeklyKept.add(weekKey);
      keepIds.add(id);
    }
    if (!monthlyKept.has(monthKey) && monthlyKept.size < (retention.monthly ?? 6)) {
      monthlyKept.add(monthKey);
      keepIds.add(id);
    }
  }

  const keepFileNames = new Set(
    okRuns.filter((r) => keepIds.has(String(r._id || r.fileName))).map((r) => r.fileName)
  );
  return okRuns.filter((r) => !keepIds.has(String(r._id || r.fileName)) && !keepFileNames.has(r.fileName));
}

export async function pruneBackups(retention, extraDir = '') {
  const allOk = await BackupRun.find({ status: 'OK' }).sort({ finishedAt: -1 }).lean();
  const toPrune = selectBackupsToPrune(allOk, retention);
  const backupDir = getBackupDir();
  let deletedCount = 0;

  for (const run of toPrune) {
    for (const dir of [backupDir, extraDir].filter(Boolean)) {
      const filePath = path.join(dir, run.fileName);
      const metaPath = `${filePath}.meta.json`;
      if (fs.existsSync(filePath)) {
        await fsp.unlink(filePath).catch(() => {});
      }
      if (fs.existsSync(metaPath)) {
        await fsp.unlink(metaPath).catch(() => {});
      }
    }
    deletedCount += 1;
  }

  if (deletedCount > 0) {
    await audit(null, 'BACKUP_PRUNED', 'BackupRun', null, { deletedCount });
  }
  return deletedCount;
}

export async function checkDiskSpace(dirPath = getBackupDir(), lastSizeBytes = 0) {
  const thresholdBytes = Math.max((lastSizeBytes || 0) * 3, 2 * 1024 * 1024 * 1024);
  try {
    await fsp.mkdir(dirPath, { recursive: true });
    if (typeof fsp.statfs !== 'function') {
      return { available: false, freeBytes: null, totalBytes: null, thresholdBytes, lowSpace: false };
    }
    const stats = await fsp.statfs(dirPath);
    const freeBytes = Number(stats.bavail) * Number(stats.bsize);
    const totalBytes = Number(stats.blocks) * Number(stats.bsize);
    return {
      available: true,
      freeBytes,
      totalBytes,
      thresholdBytes,
      lowSpace: freeBytes < thresholdBytes,
    };
  } catch {
    return { available: false, freeBytes: null, totalBytes: null, thresholdBytes, lowSpace: false };
  }
}

export async function executeBackup({ trigger = 'MANUAL', note = '', actorId = null } = {}) {
  const startedAt = new Date();
  const config = await getBackupConfig();
  const encrypt = Boolean(config.encrypt);

  const runDoc = await BackupRun.create({
    startedAt,
    trigger,
    status: 'RUNNING',
    encrypted: encrypt,
    note: note || undefined,
    extra: { configured: Boolean(config.extraDir), status: 'SKIPPED' },
  });

  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'clinic-backup-work-'));
  const backupDir = getBackupDir();
  await fsp.mkdir(backupDir, { recursive: true });

  try {
    if (encrypt && !process.env.BACKUP_PASSPHRASE) {
      throw new Error('التشفير مفعّل لكن BACKUP_PASSPHRASE غير مضبوط');
    }

    const db = mongoose.connection.db;
    const dbName = db.databaseName;
    const collections = await db.listCollections().toArray();
    const counts = {};
    const fileMap = {};

    for (const col of collections) {
      const name = col.name;
      const filePath = path.join(tempDir, `${name}.jsonl`);
      let count = 0;
      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(filePath, { encoding: 'utf8' });
        ws.on('error', reject);
        (async () => {
          try {
            const cursor = db.collection(name).find({}).batchSize(200);
            for await (const doc of cursor) {
              ws.write(`${EJSON.stringify(doc)}\n`);
              count += 1;
            }
            ws.end(resolve);
          } catch (e) {
            reject(e);
          }
        })();
      });
      counts[name] = count;
      const stat = await fsp.stat(filePath);
      fileMap[`${name}.jsonl`] = { sizeBytes: stat.size, sha256: await sha256File(filePath) };
    }

    const uploadsSrc = getUploadsDir();
    const uploadsDest = path.join(tempDir, 'uploads');
    const excludeDirs = new Set(['tmp']);
    if (!config.includeDisplayMedia) excludeDirs.add('display-media');
    const uploadsStats = await copyDirWithHashes(uploadsSrc, uploadsDest, 'uploads', fileMap, excludeDirs);

    let displayMediaList = undefined;
    if (!config.includeDisplayMedia) {
      const dmDocs = await db.collection('displaymedia').find({}).project({ _id: 1, title: 1, size: 1, sha256: 1 }).toArray();
      displayMediaList = dmDocs.map((d) => ({
        id: String(d._id),
        title: d.title,
        size: d.size,
        sha256: d.sha256,
      }));
    }

    const manifest = {
      version: 1,
      createdAt: new Date().toISOString(),
      database: dbName,
      collections: counts,
      uploads: uploadsStats,
      includeDisplayMedia: Boolean(config.includeDisplayMedia),
      ...(displayMediaList ? { displayMedia: displayMediaList } : {}),
      files: fileMap,
    };
    await fsp.writeFile(path.join(tempDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    const ts = formatClinicTimestamp(startedAt);
    const baseName = `clinic-backup-${ts}.tar.gz`;
    const tarPath = path.join(backupDir, baseName);
    const entries = await fsp.readdir(tempDir);
    await tar.c({ gzip: true, cwd: tempDir, file: tarPath }, entries);

    let finalPath = tarPath;
    let finalName = baseName;
    if (encrypt) {
      finalName = `${baseName}.enc`;
      finalPath = path.join(backupDir, finalName);
      await encryptFileStream(tarPath, finalPath, process.env.BACKUP_PASSPHRASE);
      await fsp.unlink(tarPath);
    }

    const stat = await fsp.stat(finalPath);
    const sha256 = await sha256File(finalPath);

    const sidecar = {
      version: 1,
      createdAt: manifest.createdAt,
      encrypted: encrypt,
      sizeBytes: stat.size,
      sha256,
      collections: counts,
      uploads: uploadsStats,
    };
    await fsp.writeFile(`${finalPath}.meta.json`, JSON.stringify(sidecar, null, 2), 'utf8');

    // Mandatory deep verification
    let verifyResult;
    try {
      verifyResult = await verifyBackupArchive(finalPath, process.env.BACKUP_PASSPHRASE, db);
    } catch (verifyErr) {
      const finishedAt = new Date();
      runDoc.finishedAt = finishedAt;
      runDoc.durationMs = finishedAt - startedAt;
      runDoc.status = 'VERIFY_FAILED';
      runDoc.fileName = finalName;
      runDoc.sizeBytes = stat.size;
      runDoc.sha256 = sha256;
      runDoc.counts = counts;
      runDoc.error = sanitizeErrorMessage(verifyErr);
      await runDoc.save();
      await audit(actorId ? { _id: actorId } : null, 'BACKUP_RUN', 'BackupRun', runDoc._id, {
        trigger,
        status: 'VERIFY_FAILED',
        sizeBytes: stat.size,
        durationMs: runDoc.durationMs,
      });
      return runDoc;
    }

    // Extra directory copy (non-fatal if fails)
    let extraResult = { configured: Boolean(config.extraDir), status: 'SKIPPED', message: '' };
    if (config.extraDir) {
      try {
        await fsp.mkdir(config.extraDir, { recursive: true });
        const extraArchive = path.join(config.extraDir, finalName);
        const extraMeta = `${extraArchive}.meta.json`;
        await fsp.copyFile(finalPath, extraArchive);
        await fsp.copyFile(`${finalPath}.meta.json`, extraMeta);
        const extraSha = await sha256File(extraArchive);
        if (extraSha !== sha256) {
          throw new Error('عدم تطابق sha256 للنسخة الخارجية');
        }
        extraResult = { configured: true, status: 'OK', message: 'تم النسخ والتحقق بنجاح' };
      } catch (extraErr) {
        extraResult = { configured: true, status: 'FAILED', message: sanitizeErrorMessage(extraErr) };
      }
    }

    const finishedAt = new Date();
    runDoc.finishedAt = finishedAt;
    runDoc.durationMs = finishedAt - startedAt;
    runDoc.status = 'OK';
    runDoc.fileName = finalName;
    runDoc.sizeBytes = stat.size;
    runDoc.sha256 = sha256;
    runDoc.counts = counts;
    runDoc.countDiffs = Object.keys(verifyResult.countDiffs || {}).length ? verifyResult.countDiffs : undefined;
    runDoc.extra = extraResult;
    await runDoc.save();

    await pruneBackups(config.retention, extraResult.status === 'OK' ? config.extraDir : '');

    await audit(actorId ? { _id: actorId } : null, 'BACKUP_RUN', 'BackupRun', runDoc._id, {
      trigger,
      status: 'OK',
      sizeBytes: stat.size,
      durationMs: runDoc.durationMs,
    });

    return runDoc;
  } catch (err) {
    const finishedAt = new Date();
    runDoc.finishedAt = finishedAt;
    runDoc.durationMs = finishedAt - startedAt;
    runDoc.status = 'FAILED';
    runDoc.error = sanitizeErrorMessage(err);
    await runDoc.save();

    await audit(actorId ? { _id: actorId } : null, 'BACKUP_RUN', 'BackupRun', runDoc._id, {
      trigger,
      status: 'FAILED',
      durationMs: runDoc.durationMs,
    });

    throw err;
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
  }
}

export async function isBackupRunning() {
  if (startingBackup || activeChild) return true;
  const running = await BackupRun.findOne({ status: 'RUNNING' }).lean();
  return Boolean(running);
}

export async function startBackupInBackground({ trigger = 'MANUAL', note = '', actorId = null } = {}) {
  if (startingBackup || activeChild) {
    throw new ApiError(409, 'توجد عملية نسخ احتياطي قيد التشغيل حاليًا');
  }
  startingBackup = true;
  try {
    const running = await BackupRun.findOne({ status: 'RUNNING' }).lean();
    if (running) {
      throw new ApiError(409, 'توجد عملية نسخ احتياطي قيد التشغيل حاليًا');
    }
    const runnerPath = path.resolve(__dirname, '..', 'scripts', 'backup-runner.js');
    const child = fork(runnerPath, [], {
      env: {
        ...process.env,
        BACKUP_TRIGGER: trigger,
        BACKUP_NOTE: note || '',
        BACKUP_ACTOR_ID: actorId ? String(actorId) : '',
      },
      stdio: 'inherit',
    });
    activeChild = child;
    child.on('exit', () => {
      if (activeChild === child) activeChild = null;
    });
    return { started: true, pid: child.pid };
  } finally {
    startingBackup = false;
  }
}
