import { BRAND } from '../config/brand.js';
import { getClinicProfileData } from '../services/documentService.js';
import crypto from 'node:crypto';
import Visit from '../models/Visit.js';
import Specialty from '../models/Specialty.js';
import { startOfDay } from '../utils/clock.js';
import { formatQueueCode } from '../services/queueService.js';
import { getSetting, setSetting } from '../services/settingsService.js';
import DisplayMedia from '../models/DisplayMedia.js';
import { buildPlaylist, getDisplayConfig } from '../services/displayMediaService.js';
import { addDisplayClient, makeAnnounceId } from '../services/realtimeHub.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function safeCompareKey(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function assertValidDisplayKey(req) {
  const expected = await getSetting('display.key');
  const provided = req.query.key;
  if (!safeCompareKey(provided, expected)) {
    throw new ApiError(403, 'رابط شاشة العرض غير صالح');
  }
}

export const getDisplayState = asyncHandler(async (req, res) => {
  await assertValidDisplayKey(req);

  const todayStart = startOfDay();
  const [clinicName, calledVisits, waitingAgg, specialties] = await Promise.all([
    getClinicProfileData().then((c) => c.name),
    Visit.find({ visitDate: { $gte: todayStart }, status: 'CALLED' })
      .select('queueNumber callCount lastCalledAt calledRoomName specialty')
      .populate('specialty', 'name queuePrefix')
      .sort({ lastCalledAt: -1 })
      .limit(8),
    Visit.aggregate([
      { $match: { visitDate: { $gte: todayStart }, status: 'WAITING', visitType: { $nin: ['LAB', 'RADIOLOGY'] } } },
      { $group: { _id: '$specialty', count: { $sum: 1 } } }
    ]),
    Specialty.find({ active: true }).select('name')
  ]);

  const specNameMap = new Map(specialties.map((s) => [String(s._id), s.name]));
  const calls = calledVisits.map((v) => ({
    announceId: makeAnnounceId(v._id, v.callCount || 1),
    code: formatQueueCode(v),
    roomName: v.calledRoomName || '',
    specialtyName: v.specialty?.name || '',
    calledAt: v.lastCalledAt || null
  }));

  const waiting = waitingAgg.map((row) => ({
    specialtyName: specNameMap.get(String(row._id)) || 'عيادة',
    count: row.count
  }));

  const [mediaItems, config] = await Promise.all([
    DisplayMedia.find().lean(),
    getDisplayConfig(),
  ]);
  const { playlistVersion } = buildPlaylist(mediaItems);

  res.json({
    success: true,
    data: {
      clinicName: clinicName || BRAND.name,
      serverTime: new Date().toISOString(),
      calls,
      waiting,
      mediaVersion: playlistVersion,
      config
    }
  });
});

export const streamDisplay = asyncHandler(async (req, res) => {
  await assertValidDisplayKey(req);
  addDisplayClient(req, res);
});

export const getDisplaySettings = asyncHandler(async (req, res) => {
  const [key, clinicName] = await Promise.all([
    getSetting('display.key', null),
    getClinicProfileData().then((c) => c.name)
  ]);
  res.json({
    success: true,
    data: {
      configured: Boolean(key),
      key: key || null,
      clinicName: clinicName || BRAND.name
    }
  });
});

export const generateDisplayKey = asyncHandler(async (req, res) => {
  const existing = await getSetting('display.key', null);
  const newKey = crypto.randomBytes(32).toString('hex');
  await setSetting('display.key', newKey, req.user);
  await audit(req, existing ? 'DISPLAY_KEY_REGENERATED' : 'DISPLAY_KEY_GENERATED', 'Setting', 'display.key');
  res.json({ success: true, data: { key: newKey } });
});

export const updateDisplaySettings = asyncHandler(async (req, res) => {
  const { clinicName } = req.body;
  await setSetting('clinic.name', clinicName, req.user);
  await audit(req, 'CLINIC_SETTINGS_UPDATED', 'Setting', 'clinic.name', { clinicName });
  res.json({ success: true, data: { clinicName } });
});
