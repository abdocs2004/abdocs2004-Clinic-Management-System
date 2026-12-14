import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import BackupRun from '../models/BackupRun.js';
import {
  checkDiskSpace,
  getBackupConfig,
  getBackupDir,
  isBackupRunning,
  startBackupInBackground,
  testExtraDirAccess,
  updateBackupConfig,
} from '../services/backupService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';

const TWENTY_SIX_HOURS_MS = 26 * 60 * 60 * 1000;

export const getBackupStatus = asyncHandler(async (req, res) => {
  const [config, lastOk, lastRun, running] = await Promise.all([
    getBackupConfig(),
    BackupRun.findOne({ status: 'OK' }).sort({ finishedAt: -1 }).lean(),
    BackupRun.findOne().sort({ startedAt: -1 }).lean(),
    isBackupRunning(),
  ]);

  const disk = await checkDiskSpace(getBackupDir(), lastOk?.sizeBytes || 0);
  const alerts = [];

  if (!lastOk || Date.now() - new Date(lastOk.finishedAt || lastOk.startedAt).getTime() > TWENTY_SIX_HOURS_MS) {
    alerts.push({
      level: 'error',
      code: 'NO_RECENT_BACKUP',
      message: 'لا توجد نسخة احتياطية ناجحة منذ أكثر من 26 ساعة',
    });
  }

  if (lastRun && (lastRun.status === 'FAILED' || lastRun.status === 'VERIFY_FAILED')) {
    alerts.push({
      level: 'error',
      code: 'LAST_RUN_FAILED',
      message: `فشل آخر تشغيل للنسخ الاحتياطي (${lastRun.status})`,
    });
  }

  if (config.extraDir && lastOk?.extra?.configured && lastOk.extra.status === 'FAILED') {
    alerts.push({
      level: 'warning',
      code: 'EXTRA_DIR_FAILED',
      message: `فشل نسخ النسخة الخارجية: ${lastOk.extra.message || 'تعذر الوصول للمجلد'}`,
    });
  }

  if (disk.available && disk.lowSpace) {
    alerts.push({
      level: 'warning',
      code: 'LOW_DISK_SPACE',
      message: 'المساحة الحرة في قرص النسخ الاحتياطي منخفضة',
    });
  }

  if (config.encrypt && !process.env.BACKUP_PASSPHRASE) {
    alerts.push({
      level: 'error',
      code: 'MISSING_PASSPHRASE',
      message: 'التشفير مفعّل لكن متغير البيئة BACKUP_PASSPHRASE غير مضبوط',
    });
  }

  res.json({
    success: true,
    data: {
      running,
      lastOk: lastOk
        ? {
            _id: lastOk._id,
            finishedAt: lastOk.finishedAt,
            sizeBytes: lastOk.sizeBytes,
            encrypted: lastOk.encrypted,
            extra: lastOk.extra,
          }
        : null,
      lastRun: lastRun
        ? {
            _id: lastRun._id,
            startedAt: lastRun.startedAt,
            finishedAt: lastRun.finishedAt,
            trigger: lastRun.trigger,
            status: lastRun.status,
            error: lastRun.error,
          }
        : null,
      disk,
      config,
      passphraseConfigured: Boolean(process.env.BACKUP_PASSPHRASE),
      alerts,
    },
  });
});

export const listBackups = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 30));
  const skip = (page - 1) * limit;

  const [runs, total] = await Promise.all([
    BackupRun.find().sort({ startedAt: -1 }).skip(skip).limit(limit).lean(),
    BackupRun.countDocuments(),
  ]);

  res.json({
    success: true,
    data: runs,
    meta: { page, limit, total },
  });
});

export const runBackup = asyncHandler(async (req, res) => {
  const result = await startBackupInBackground({
    trigger: 'MANUAL',
    actorId: req.user._id,
  });
  res.status(202).json({
    success: true,
    data: result,
  });
});

export const putBackupConfig = asyncHandler(async (req, res) => {
  const updated = await updateBackupConfig(req.body, req.user._id);
  res.json({
    success: true,
    data: updated,
  });
});

export const postTestExtraDir = asyncHandler(async (req, res) => {
  const result = await testExtraDirAccess(req.body.extraDir);
  res.json({
    success: true,
    data: result,
  });
});

export const downloadBackup = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(404, 'سجل النسخة غير موجود');
  }

  const run = await BackupRun.findById(id).lean();
  if (!run || run.status !== 'OK' || !run.fileName) {
    throw new ApiError(404, 'ملف النسخة غير متاح للتنزيل');
  }

  const safeName = path.basename(run.fileName);
  const filePath = path.join(getBackupDir(), safeName);
  if (!fs.existsSync(filePath)) {
    throw new ApiError(404, 'ملف النسخة غير موجود على القرص');
  }

  await audit(req.user, 'BACKUP_DOWNLOADED', 'BackupRun', run._id, {
    encrypted: Boolean(run.encrypted),
    sizeBytes: run.sizeBytes,
  });

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  if (!run.encrypted) {
    res.setHeader('X-Backup-Unencrypted-Warning', 'true');
  }

  fs.createReadStream(filePath).pipe(res);
});
