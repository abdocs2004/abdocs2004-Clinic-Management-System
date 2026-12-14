export function getClinicTimezone() {
  return process.env.CLINIC_TIMEZONE || 'Africa/Cairo';
}

function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const parts = formatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour === '24' ? '0' : map.hour),
    minute: Number(map.minute),
    second: Number(map.second)
  };
}

function zonedMidnightToUtc(year, month, day, timeZone) {
  const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  let guess = targetUtc;
  for (let i = 0; i < 2; i += 1) {
    const zoned = getZonedParts(new Date(guess), timeZone);
    const zonedAsUtc = Date.UTC(zoned.year, zoned.month - 1, zoned.day, zoned.hour, zoned.minute, zoned.second, 0);
    const diff = zonedAsUtc - targetUtc;
    if (diff === 0) break;
    guess -= diff;
  }
  return new Date(guess);
}

export function dayKey(date = new Date()) {
  const tz = getClinicTimezone();
  const { year, month, day } = getZonedParts(new Date(date), tz);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function startOfDay(date = new Date()) {
  const tz = getClinicTimezone();
  const { year, month, day } = getZonedParts(new Date(date), tz);
  return zonedMidnightToUtc(year, month, day, tz);
}

export function endOfDay(date = new Date()) {
  const tz = getClinicTimezone();
  const { year, month, day } = getZonedParts(new Date(date), tz);
  const nextMidnight = zonedMidnightToUtc(year, month, day + 1, tz);
  return new Date(nextMidnight.getTime() - 1);
}
