import Visit from '../models/Visit.js';
import { audit } from './audit.js';
import { startOfDay } from './clock.js';
import { emitStaffEvent, emitDisplayStateChanged } from '../services/realtimeHub.js';

const AUTO_CANCEL_REASON = 'إغلاق تلقائي: لم يُستكمل في اليوم نفسه';

export async function closeStaleVisits() {
  const todayStart = startOfDay();
  const staleVisits = await Visit.find({
    visitDate: { $lt: todayStart },
    status: { $in: ['WAITING', 'CALLED'] }
  }).select('_id status visitDate');

  if (staleVisits.length === 0) return 0;

  const now = new Date();
  let closedCount = 0;

  for (const stale of staleVisits) {
    const updated = await Visit.findOneAndUpdate(
      { _id: stale._id, status: { $in: ['WAITING', 'CALLED'] } },
      { status: 'CANCELLED', cancelledAt: now, cancelReason: AUTO_CANCEL_REASON },
      { new: true }
    );
    if (updated) {
      closedCount += 1;
      await audit(null, 'VISIT_AUTO_CANCELLED', 'Visit', updated._id, {
        previousStatus: stale.status,
        visitDate: stale.visitDate,
        reason: AUTO_CANCEL_REASON
      });
    }
  }

  if (closedCount > 0) {
    emitStaffEvent({ type: 'queue.changed', status: 'CANCELLED' });
    emitDisplayStateChanged();
  }
  return closedCount;
}
