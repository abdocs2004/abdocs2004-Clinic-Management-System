import Visit from '../models/Visit.js';
import { startOfDay } from '../utils/clock.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { emitStaffEvent, emitDisplayStateChanged } from './realtimeHub.js';

export async function listStuckVisits() {
  return Visit.find({
    status: 'IN_CONSULTATION',
    visitDate: { $lt: startOfDay() }
  })
    .populate('patient', 'serialNumber fullName phone')
    .populate('doctor', 'name')
    .populate('specialty', 'name code uiProfile')
    .sort({ visitDate: 1 });
}

export async function forceCloseVisit(visitId, reason, req) {
  const visit = await Visit.findById(visitId);
  if (!visit) {
    throw new ApiError(404, 'الزيارة غير موجودة');
  }

  if (visit.status !== 'IN_CONSULTATION' || visit.visitDate >= startOfDay()) {
    throw new ApiError(409, 'يمكن إغلاق زيارات الكشف المعلّقة من أيام سابقة فقط');
  }

  const previousStatus = visit.status;
  visit.status = 'CANCELLED';
  visit.cancelReason = reason;
  visit.cancelledAt = new Date();
  await visit.save();

  await audit(req, 'VISIT_FORCE_CLOSED', 'Visit', visit._id, { previousStatus, reason });
  emitStaffEvent({ type: 'queue.changed', visitId: String(visit._id), status: 'CANCELLED' });
  emitDisplayStateChanged();
  return visit;
}
