// ملاحظة معمارية: الحالة محفوظة في الذاكرة داخل العملية (in-process)،
// لذلك يلزم تشغيل نسخة واحدة فقط من الخادم (لا يُستخدم PM2 cluster).
import crypto from 'node:crypto';
import { ApiError } from '../utils/apiError.js';

const MAX_STAFF_PER_USER = 5;
const MAX_DISPLAY_CLIENTS = 50;

let eventCounter = 0;
const staffClients = new Map(); // userId -> Set<res>
const displayClients = new Set(); // Set<res>

export function getHeartbeatMs() {
  const val = Number(process.env.SSE_HEARTBEAT_MS || 25000);
  return Number.isFinite(val) && val >= 1000 ? val : 25000;
}

export function setupSseHeaders(req, res) {
  req.socket.setTimeout(0);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

function writeSseEvent(res, id, event) {
  res.write(`id: ${id}\ndata: ${JSON.stringify(event)}\n\n`);
}

export function addStaffClient(req, res, userId) {
  const key = String(userId);
  const existing = staffClients.get(key) || new Set();
  if (existing.size >= MAX_STAFF_PER_USER) {
    throw new ApiError(429, 'تم بلوغ الحد الأقصى لاتصالات التحديث اللحظي لهذا المستخدم');
  }

  setupSseHeaders(req, res);
  existing.add(res);
  staffClients.set(key, existing);

  res.write(': connected\n\n');
  const hb = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { /* ignore */ }
  }, getHeartbeatMs());
  hb.unref();

  req.on('close', () => {
    clearInterval(hb);
    const set = staffClients.get(key);
    if (set) {
      set.delete(res);
      if (set.size === 0) staffClients.delete(key);
    }
  });
}

export function addDisplayClient(req, res) {
  if (displayClients.size >= MAX_DISPLAY_CLIENTS) {
    throw new ApiError(429, 'تم بلوغ الحد الأقصى لشاشات العرض المتصلة');
  }

  setupSseHeaders(req, res);
  displayClients.add(res);

  res.write(': connected\n\n');
  const hb = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { /* ignore */ }
  }, getHeartbeatMs());
  hb.unref();

  req.on('close', () => {
    clearInterval(hb);
    displayClients.delete(res);
  });
}

export function publish(channel, event) {
  eventCounter += 1;
  const id = eventCounter;
  if (channel === 'staff') {
    for (const set of staffClients.values()) {
      for (const res of set) {
        try { writeSseEvent(res, id, event); } catch { /* ignore */ }
      }
    }
  } else if (channel === 'display') {
    for (const res of displayClients) {
      try { writeSseEvent(res, id, event); } catch { /* ignore */ }
    }
  }
}

export function emitStaffEvent(event) {
  try {
    publish('staff', { ...event, at: new Date().toISOString() });
  } catch (err) {
    console.error('emitStaffEvent error:', err.message);
  }
}

export function makeAnnounceId(visitId, callCount = 1) {
  return crypto.createHash('sha1').update(`${visitId}:${callCount}`).digest('hex').slice(0, 12);
}

export function emitDisplayCall(visit, { recall = false } = {}) {
  try {
    if (!visit) return;
    publish('display', {
      type: 'call',
      announceId: makeAnnounceId(visit._id, visit.callCount || 1),
      code: visit.queueCode || String(visit.queueNumber),
      roomName: visit.calledRoomName || visit.doctor?.room?.name || '',
      specialtyName: visit.specialty?.name || '',
      calledAt: visit.lastCalledAt || new Date().toISOString(),
      recall
    });
  } catch (err) {
    console.error('emitDisplayCall error:', err.message);
  }
}

export function emitDisplayStateChanged() {
  try {
    publish('display', { type: 'state-changed', at: new Date().toISOString() });
  } catch (err) {
    console.error('emitDisplayStateChanged error:', err.message);
  }
}

export function emitDisplayMediaChanged(version) {
  try {
    publish('display', { type: 'media-changed', version, at: new Date().toISOString() });
  } catch (err) {
    console.error('emitDisplayMediaChanged error:', err.message);
  }
}

export function stats() {
  let staffCount = 0;
  for (const set of staffClients.values()) staffCount += set.size;
  return { staff: staffCount, display: displayClients.size };
}
