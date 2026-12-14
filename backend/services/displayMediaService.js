import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import DisplayMedia from '../models/DisplayMedia.js';
import { getSetting, setSetting } from './settingsService.js';
import { checkDiskSpace, getUploadsDir, sha256File } from './backupService.js';
import { getClinicDateKey } from './backupService.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

const STORED_NAME_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|webm)$/i;
const MP4_BRANDS = new Set(['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'M4A ', 'qt  ', 'MSNV', '3gp4', '3gp5']);

export function getMediaLimits() {
  return {
    maxImageBytes: Number(process.env.MAX_DISPLAY_IMAGE_MB || 10) * 1024 * 1024,
    maxVideoBytes: Number(process.env.MAX_DISPLAY_VIDEO_MB || 200) * 1024 * 1024,
    maxTotalBytes: Number(process.env.MAX_DISPLAY_MEDIA_TOTAL_MB || 2048) * 1024 * 1024,
    maxItems: Number(process.env.MAX_DISPLAY_MEDIA_ITEMS || 100),
  };
}

export function getDisplayMediaDir() {
  return path.resolve(getUploadsDir(), 'display-media');
}

export function getDisplayTmpDir() {
  return path.resolve(getUploadsDir(), 'tmp');
}

export function resolveMediaFilePath(storedName) {
  if (!storedName || !STORED_NAME_RE.test(storedName)) {
    throw new ApiError(404, 'الملف غير موجود');
  }
  const baseDir = getDisplayMediaDir();
  const resolved = path.resolve(baseDir, storedName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new ApiError(404, 'الملف غير موجود');
  }
  return resolved;
}

export async function cleanupStaleTmpFiles(maxAgeMs = 60 * 60 * 1000) {
  const tmpDir = getDisplayTmpDir();
  if (!fs.existsSync(tmpDir)) return 0;
  const now = Date.now();
  let removed = 0;
  for (const entry of await fsp.readdir(tmpDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const p = path.join(tmpDir, entry.name);
    try {
      const st = await fsp.stat(p);
      if (now - st.mtimeMs > maxAgeMs) {
        await fsp.unlink(p);
        removed += 1;
      }
    } catch {}
  }
  return removed;
}

export async function detectMediaType(filePath) {
  const fd = await fsp.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(64);
    const { bytesRead } = await fd.read(buf, 0, 64, 0);
    if (bytesRead >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { type: 'IMAGE', mimeType: 'image/jpeg', ext: 'jpg' };
    }
    if (
      bytesRead >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { type: 'IMAGE', mimeType: 'image/png', ext: 'png' };
    }
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { type: 'IMAGE', mimeType: 'image/webp', ext: 'webp' };
    }
    if (bytesRead >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      const brand = buf.subarray(8, 12).toString('ascii');
      if (MP4_BRANDS.has(brand)) {
        return { type: 'VIDEO', mimeType: 'video/mp4', ext: 'mp4' };
      }
    }
    if (bytesRead >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
      const headerStr = buf.subarray(0, bytesRead).toString('latin1').toLowerCase();
      if (headerStr.includes('webm')) {
        return { type: 'VIDEO', mimeType: 'video/webm', ext: 'webm' };
      }
    }
    throw new ApiError(415, 'نوع الملف غير مدعوم. المسموح: صور JPG/PNG/WEBP أو فيديو MP4 (H.264)/WEBM');
  } finally {
    await fd.close();
  }
}

async function moveFile(src, dest) {
  try {
    await fsp.rename(src, dest);
  } catch (err) {
    if (err.code === 'EXDEV') {
      await fsp.copyFile(src, dest);
      await fsp.unlink(src);
    } else {
      throw err;
    }
  }
}

export async function addDisplayMedia({ tempPath, originalName, size, body, actor }) {
  try {
    const detected = await detectMediaType(tempPath);
    const limits = getMediaLimits();

    if (detected.type === 'IMAGE' && size > limits.maxImageBytes) {
      throw new ApiError(413, `حجم الصورة يتجاوز الحد المسموح (${Math.round(limits.maxImageBytes / (1024 * 1024))}MB)`);
    }
    if (detected.type === 'VIDEO' && size > limits.maxVideoBytes) {
      throw new ApiError(413, `حجم الفيديو يتجاوز الحد المسموح (${Math.round(limits.maxVideoBytes / (1024 * 1024))}MB)`);
    }

    const existing = await DisplayMedia.find().select('size order').lean();
    if (existing.length >= limits.maxItems) {
      throw new ApiError(409, `تم الوصول للحد الأقصى لعدد عناصر الوسائط (${limits.maxItems})`);
    }
    const totalBytes = existing.reduce((sum, item) => sum + (item.size || 0), 0);
    if (totalBytes + size > limits.maxTotalBytes) {
      throw new ApiError(409, 'تم تجاوز الحد الإجمالي لتخزين وسائط شاشة العرض');
    }

    const mediaDir = getDisplayMediaDir();
    await fsp.mkdir(mediaDir, { recursive: true });
    const disk = await checkDiskSpace(mediaDir, 0);
    const minRequired = Math.max(size * 2, 1024 * 1024 * 1024);
    if (disk.available && disk.freeBytes < minRequired) {
      throw new ApiError(409, 'المساحة الحرة على القرص غير كافية لحفظ الملف');
    }

    const sha256 = await sha256File(tempPath);
    const storedName = `${crypto.randomUUID()}.${detected.ext}`;
    const destPath = path.join(mediaDir, storedName);
    await moveFile(tempPath, destPath);

    const maxOrder = existing.reduce((m, it) => Math.max(m, it.order || 0), 0);
    const doc = await DisplayMedia.create({
      type: detected.type,
      title: body.title,
      originalName: String(originalName || '').slice(0, 255),
      storedName,
      mimeType: detected.mimeType,
      size,
      sha256,
      durationSec: detected.type === 'IMAGE' ? Number(body.durationSec || 10) : 10,
      order: maxOrder + 1,
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : true,
      activeFrom: body.activeFrom || null,
      activeTo: body.activeTo || null,
      uploadedBy: actor?._id,
    });

    await audit(actor, 'DISPLAY_MEDIA_ADDED', 'DisplayMedia', doc._id, {
      type: doc.type,
      size: doc.size,
    });

    return doc;
  } catch (err) {
    if (tempPath && fs.existsSync(tempPath)) {
      await fsp.unlink(tempPath).catch(() => {});
    }
    throw err;
  }
}

export function buildPlaylist(items, now = new Date()) {
  const today = getClinicDateKey(now);
  const active = [...items]
    .filter((it) => {
      if (!it.enabled) return false;
      if (it.activeFrom && today < it.activeFrom) return false;
      if (it.activeTo && today > it.activeTo) return false;
      return true;
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const mapped = active.map((it) => ({
    id: String(it._id),
    type: it.type,
    title: it.title,
    durationSec: it.type === 'IMAGE' ? it.durationSec || 10 : undefined,
    mimeType: it.mimeType,
    v: String(it.sha256 || '').slice(0, 8),
  }));

  const playlistVersion = crypto
    .createHash('sha256')
    .update(JSON.stringify(mapped))
    .digest('hex')
    .slice(0, 12);

  return { items: mapped, playlistVersion };
}

export const DISPLAY_CONFIG_DEFAULTS = {
  fit: 'contain',
  showWaitingCounts: true,
  idleMessage: 'أهلًا بكم',
  callsSide: 'right',
  videoSlotMinutes: 5,
  imageBlockMinutes: 2,
};

export async function getDisplayConfig() {
  const existing = await getSetting('display.config');
  if (existing) return { ...DISPLAY_CONFIG_DEFAULTS, ...existing };
  await setSetting('display.config', DISPLAY_CONFIG_DEFAULTS, null);
  return { ...DISPLAY_CONFIG_DEFAULTS };
}

export async function updateDisplayConfig(patch, actor) {
  const current = await getDisplayConfig();
  const next = { ...current, ...patch };
  await setSetting('display.config', next, actor?._id || null);
  await audit(actor, 'DISPLAY_CONFIG_UPDATED', 'Setting', null, next);
  return next;
}
