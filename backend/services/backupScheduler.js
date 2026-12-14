import BackupRun from '../models/BackupRun.js';
import { getBackupConfig, isBackupRunning, startBackupInBackground } from './backupService.js';
import { getClinicTimezone } from '../utils/clock.js';

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const THREE_MINUTES_MS = 3 * 60 * 1000;
const RETRY_DELAY_MS = 30 * 60 * 1000;
const MAX_RETRIES = 3;

function getZonedParts(date, timeZone = getClinicTimezone()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: map.hour === '24' ? 0 : Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

/**
 * Converts a clinic-local (year, month, day, hour, minute) to a UTC Date,
 * handling DST transitions safely by iterative offset refinement.
 */
export function zonedTimeToUtc({ year, month, day, hour, minute }, timeZone = getClinicTimezone()) {
  const targetUtcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = new Date(targetUtcGuess);
  for (let i = 0; i < 3; i++) {
    const p = getZonedParts(candidate, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
    const diff = targetUtcGuess - asUtc;
    if (diff === 0) break;
    candidate = new Date(candidate.getTime() + diff);
  }
  return candidate;
}

function addDays(year, month, day, delta) {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function findLastScheduledSlot(now, times = ['22:00'], timeZone = getClinicTimezone()) {
  if (!Array.isArray(times) || times.length === 0) return null;
  const nowParts = getZonedParts(now, timeZone);
  const today = { year: nowParts.year, month: nowParts.month, day: nowParts.day };
  const yesterday = addDays(today.year, today.month, today.day, -1);

  const slots = [];
  for (const d of [yesterday, today]) {
    for (const t of times) {
      const m = /^(\d{2}):(\d{2})$/.exec(String(t).trim());
      if (!m) continue;
      const slot = zonedTimeToUtc(
        { year: d.year, month: d.month, day: d.day, hour: Number(m[1]), minute: Number(m[2]) },
        timeZone
      );
      if (slot.getTime() <= now.getTime()) {
        slots.push(slot);
      }
    }
  }
  if (slots.length === 0) return null;
  slots.sort((a, b) => b.getTime() - a.getTime());
  return slots[0];
}

export function computeBackupDueState({
  now = new Date(),
  times = ['22:00'],
  lastOkFinishedAt = null,
  lastAttemptAt = null,
  consecutiveFailures = 0,
  isStartupCatchup = false,
  timeZone = getClinicTimezone(),
}) {
  const lastSlot = findLastScheduledSlot(now, times, timeZone);
  if (!lastSlot) return { due: false, lastSlot: null, reason: 'no_slot' };

  const okTime = lastOkFinishedAt ? new Date(lastOkFinishedAt).getTime() : 0;
  if (okTime >= lastSlot.getTime()) {
    return { due: false, lastSlot, reason: 'already_backed_up' };
  }

  if (consecutiveFailures >= MAX_RETRIES) {
    return { due: false, lastSlot, reason: 'max_retries_reached' };
  }

  if (consecutiveFailures > 0 && lastAttemptAt) {
    const elapsed = now.getTime() - new Date(lastAttemptAt).getTime();
    if (elapsed < RETRY_DELAY_MS) {
      return { due: false, lastSlot, reason: 'retry_cooldown' };
    }
  }

  return {
    due: true,
    lastSlot,
    trigger: isStartupCatchup ? 'CATCHUP' : 'SCHEDULED',
  };
}

async function checkAndRunScheduledBackup(isStartupCatchup = false) {
  try {
    const config = await getBackupConfig();
    if (!config.enabled) return;
    if (await isBackupRunning()) return;

    const lastOk = await BackupRun.findOne({ status: 'OK' }).sort({ finishedAt: -1 }).lean();
    const recentRuns = await BackupRun.find({ trigger: { $in: ['SCHEDULED', 'CATCHUP'] } })
      .sort({ startedAt: -1 })
      .limit(5)
      .lean();

    let consecutiveFailures = 0;
    for (const r of recentRuns) {
      if (r.status === 'OK') break;
      if (r.status === 'FAILED' || r.status === 'VERIFY_FAILED') consecutiveFailures += 1;
    }

    const lastAttemptAt = recentRuns[0]?.startedAt || null;
    const state = computeBackupDueState({
      now: new Date(),
      times: config.times,
      lastOkFinishedAt: lastOk?.finishedAt || null,
      lastAttemptAt,
      consecutiveFailures,
      isStartupCatchup,
    });

    if (state.due) {
      await startBackupInBackground({ trigger: state.trigger });
    }
  } catch (err) {
    console.error('Backup scheduler check failed:', err.message);
  }
}

export function startBackupScheduler() {
  const startupTimer = setTimeout(() => {
    checkAndRunScheduledBackup(true);
  }, THREE_MINUTES_MS);
  startupTimer.unref();

  const intervalTimer = setInterval(() => {
    checkAndRunScheduledBackup(false);
  }, FIVE_MINUTES_MS);
  intervalTimer.unref();

  return () => {
    clearTimeout(startupTimer);
    clearInterval(intervalTimer);
  };
}
