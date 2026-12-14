import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import DisplayMedia from '../models/DisplayMedia.js';
import {
  addDisplayMedia,
  buildPlaylist,
  getDisplayConfig,
  getDisplayMediaDir,
  getMediaLimits,
  resolveMediaFilePath,
  updateDisplayConfig,
} from '../services/displayMediaService.js';
import { checkDiskSpace } from '../services/backupService.js';
import { getSetting } from '../services/settingsService.js';
import { emitDisplayMediaChanged } from '../services/realtimeHub.js';
import { createDisplayMediaSchema } from '../validators/adminValidators.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';

async function assertDisplayKey(req) {
  const provided = String(req.query.key || req.headers['x-display-key'] || '');
  const stored = await getSetting('display.key');
  if (!stored || !provided) throw new ApiError(403, 'مفتاح شاشة العرض غير صالح');
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(String(stored), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new ApiError(403, 'مفتاح شاشة العرض غير صالح');
  }
}

async function broadcastMediaChange() {
  const all = await DisplayMedia.find().lean();
  const { playlistVersion } = buildPlaylist(all);
  emitDisplayMediaChanged(playlistVersion);
  return playlistVersion;
}

export const listAdminDisplayMedia = asyncHandler(async (req, res) => {
  const items = await DisplayMedia.find().sort({ order: 1, createdAt: 1 }).lean();
  const totalBytes = items.reduce((s, it) => s + (it.size || 0), 0);
  const disk = await checkDiskSpace(getDisplayMediaDir(), 0);
  const limits = getMediaLimits();

  res.json({
    success: true,
    data: items.map((it) => ({
      id: String(it._id),
      type: it.type,
      title: it.title,
      mimeType: it.mimeType,
      size: it.size,
      durationSec: it.durationSec,
      order: it.order,
      enabled: it.enabled,
      activeFrom: it.activeFrom,
      activeTo: it.activeTo,
      v: String(it.sha256 || '').slice(0, 8),
      createdAt: it.createdAt,
    })),
    meta: {
      limits,
      totalBytes,
      freeBytes: disk.available ? disk.freeBytes : null,
      allowedTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'],
    },
  });
});

export const uploadDisplayMedia = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'الملف مطلوب');
  }
  const parsed = createDisplayMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    await fsp.unlink(req.file.path).catch(() => {});
    const issue = parsed.error.issues[0];
    throw new ApiError(400, `خطأ في الحقل (${issue.path.join('.')}): ${issue.message}`);
  }

  const doc = await addDisplayMedia({
    tempPath: req.file.path,
    originalName: req.file.originalname,
    size: req.file.size,
    body: parsed.data,
    actor: req.user,
  });

  await broadcastMediaChange();

  res.status(201).json({
    success: true,
    data: {
      id: String(doc._id),
      type: doc.type,
      title: doc.title,
      mimeType: doc.mimeType,
      size: doc.size,
      durationSec: doc.durationSec,
      order: doc.order,
      enabled: doc.enabled,
      activeFrom: doc.activeFrom,
      activeTo: doc.activeTo,
      v: String(doc.sha256 || '').slice(0, 8),
      createdAt: doc.createdAt,
    },
  });
});

export const updateDisplayMedia = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'العنصر غير موجود');
  const doc = await DisplayMedia.findById(id);
  if (!doc) throw new ApiError(404, 'العنصر غير موجود');

  const { title, durationSec, enabled, activeFrom, activeTo } = req.body;
  if (title !== undefined) doc.title = title;
  if (durationSec !== undefined && doc.type === 'IMAGE') doc.durationSec = durationSec;
  if (enabled !== undefined) doc.enabled = enabled;
  if (activeFrom !== undefined) doc.activeFrom = activeFrom;
  if (activeTo !== undefined) doc.activeTo = activeTo;
  await doc.save();

  await audit(req.user, 'DISPLAY_MEDIA_UPDATED', 'DisplayMedia', doc._id, {
    enabled: doc.enabled,
    durationSec: doc.durationSec,
  });
  await broadcastMediaChange();

  res.json({
    success: true,
    data: {
      id: String(doc._id),
      type: doc.type,
      title: doc.title,
      mimeType: doc.mimeType,
      size: doc.size,
      durationSec: doc.durationSec,
      order: doc.order,
      enabled: doc.enabled,
      activeFrom: doc.activeFrom,
      activeTo: doc.activeTo,
    },
  });
});

export const reorderDisplayMedia = asyncHandler(async (req, res) => {
  const { ids } = req.body;
  const all = await DisplayMedia.find().select('_id').lean();
  const allSet = new Set(all.map((d) => String(d._id)));
  const uniqueIds = new Set(ids);

  if (uniqueIds.size !== ids.length || uniqueIds.size !== allSet.size || ids.some((id) => !allSet.has(id))) {
    throw new ApiError(400, 'قائمة المعرّفات يجب أن تشمل جميع العناصر بدون تكرار');
  }

  const ops = ids.map((id, idx) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(id) },
      update: { $set: { order: idx + 1 } },
    },
  }));
  await DisplayMedia.bulkWrite(ops);

  await audit(req.user, 'DISPLAY_MEDIA_REORDERED', 'DisplayMedia', null, { count: ids.length });
  await broadcastMediaChange();

  res.json({ success: true, data: { reordered: ids.length } });
});

export const deleteDisplayMedia = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'العنصر غير موجود');
  const doc = await DisplayMedia.findById(id);
  if (!doc) throw new ApiError(404, 'العنصر غير موجود');

  const filePath = resolveMediaFilePath(doc.storedName);
  await doc.deleteOne();
  if (fs.existsSync(filePath)) {
    await fsp.unlink(filePath).catch(() => {});
  }

  await audit(req.user, 'DISPLAY_MEDIA_REMOVED', 'DisplayMedia', doc._id, { type: doc.type });
  await broadcastMediaChange();

  res.json({ success: true, data: { deleted: true } });
});

export const putDisplayConfig = asyncHandler(async (req, res) => {
  const updated = await updateDisplayConfig(req.body, req.user);
  await broadcastMediaChange();
  res.json({ success: true, data: updated });
});

export const getDisplayPlaylist = asyncHandler(async (req, res) => {
  await assertDisplayKey(req);
  const [all, config] = await Promise.all([DisplayMedia.find().lean(), getDisplayConfig()]);
  const { items, playlistVersion } = buildPlaylist(all);
  res.json({
    success: true,
    data: { items, playlistVersion, config },
  });
});

export const streamDisplayMediaFile = asyncHandler(async (req, res) => {
  await assertDisplayKey(req);
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'العنصر غير موجود');

  const all = await DisplayMedia.find().lean();
  const { items } = buildPlaylist(all);
  if (!items.some((it) => it.id === id)) {
    throw new ApiError(404, 'العنصر غير متاح حاليًا');
  }

  const doc = all.find((it) => String(it._id) === id);
  if (!doc) throw new ApiError(404, 'العنصر غير موجود');

  const filePath = resolveMediaFilePath(doc.storedName);
  if (!fs.existsSync(filePath)) throw new ApiError(404, 'الملف غير موجود');

  const stat = await fsp.stat(filePath);
  const total = stat.size;

  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

  const range = req.headers.range;
  if (!range) {
    res.setHeader('Content-Length', total);
    if (req.method === 'HEAD') return res.status(200).end();
    return fs.createReadStream(filePath).pipe(res);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match) {
    res.setHeader('Content-Range', `bytes */${total}`);
    return res.status(416).end();
  }

  const [, startStr, endStr] = match;
  let start;
  let end;
  if (startStr === '' && endStr !== '') {
    const suffix = Number(endStr);
    if (!Number.isFinite(suffix) || suffix <= 0) {
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.status(416).end();
    }
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? total - 1 : Number(endStr);
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= total || start > end) {
    res.setHeader('Content-Range', `bytes */${total}`);
    return res.status(416).end();
  }

  const chunkSize = end - start + 1;
  res.status(206);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
  res.setHeader('Content-Length', chunkSize);
  if (req.method === 'HEAD') return res.end();
  return fs.createReadStream(filePath, { start, end }).pipe(res);
});
