import assert from 'node:assert/strict';
import { startOfDay, endOfDay, dayKey } from '../utils/clock.js';

process.env.CLINIC_TIMEZONE = 'Africa/Cairo';

// 2026-01-15T22:30:00Z = 2026-01-16 00:30:00 في القاهرة (UTC+2)
const afterCairoMidnight = new Date('2026-01-15T22:30:00.000Z');
// 2026-01-15T21:30:00Z = 2026-01-15 23:30:00 في القاهرة (UTC+2)
const beforeCairoMidnight = new Date('2026-01-15T21:30:00.000Z');

assert.equal(dayKey(afterCairoMidnight), '2026-01-16', `Expected 2026-01-16 under TZ=${process.env.TZ}`);
assert.equal(dayKey(beforeCairoMidnight), '2026-01-15', `Expected 2026-01-15 under TZ=${process.env.TZ}`);

const startAfter = startOfDay(afterCairoMidnight);
const endAfter = endOfDay(afterCairoMidnight);

assert.equal(startAfter.toISOString(), '2026-01-15T22:00:00.000Z', `startOfDay mismatch under TZ=${process.env.TZ}`);
assert.equal(endAfter.toISOString(), '2026-01-16T21:59:59.999Z', `endOfDay mismatch under TZ=${process.env.TZ}`);

console.log(`PASS [TZ=${process.env.TZ || 'default'}]: dayKey=${dayKey(afterCairoMidnight)}, start=${startAfter.toISOString()}, end=${endAfter.toISOString()}`);
