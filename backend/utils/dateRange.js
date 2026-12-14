import { ApiError } from './apiError.js';
import { startOfDay, endOfDay } from './clock.js';

// Resolves the ?from=&to= / ?range=today|7d|month query params used by every
// analytics endpoint into a concrete { start, end } Date pair, computed on
// the backend in CLINIC_TIMEZONE (never trust a range computed client-side).
export function resolveDateRange(query) {
  const now = new Date();

  if (query.from || query.to) {
    const fromDate = query.from ? new Date(query.from) : new Date(0);
    const toDate = query.to ? new Date(query.to) : now;
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new ApiError(400, 'Invalid from/to date');
    }
    const start = query.from ? startOfDay(fromDate) : new Date(0);
    const end = query.to ? endOfDay(toDate) : now;
    return { start, end };
  }

  const startOfToday = startOfDay(now);

  switch (query.range) {
    case '7d': {
      const start = startOfDay(new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000));
      return { start, end: now };
    }
    case 'month': {
      const monthFirst = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);
      return { start: startOfDay(monthFirst), end: now };
    }
    case 'today':
    default:
      return { start: startOfToday, end: now };
  }
}
