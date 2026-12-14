import CashShift from '../models/CashShift.js';
import CashMovement from '../models/CashMovement.js';
import Payment from '../models/Payment.js';
import { getBillingConfig } from './serviceCatalogService.js';
import { assertDayOpen, computeShiftSummary } from './shiftService.js';
import { emitStaffEvent } from './realtimeHub.js';
import { dayKey } from '../utils/clock.js';
import { toCents } from '../utils/money.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

export async function reviewShift(shiftId, { note }, user) {
  const shift = await CashShift.findById(shiftId);
  if (!shift) throw new ApiError(404, 'الوردية غير موجودة');
  if (shift.status !== 'CLOSED') {
    throw new ApiError(409, 'لا يمكن اعتماد وردية مفتوحة');
  }
  if (shift.reviewStatus === 'APPROVED') {
    throw new ApiError(409, 'الوردية معتمدة مسبقًا');
  }

  const dk = dayKey(new Date(shift.openedAt));
  await assertDayOpen(dk);

  const absVarianceCents = Math.abs(toCents(shift.variance || 0));
  if (absVarianceCents > 0 && (!note || String(note).trim().length < 3)) {
    throw new ApiError(400, 'يوجد فرق في النقدية؛ الملاحظة إلزامية (3 أحرف على الأقل)');
  }

  shift.reviewStatus = 'APPROVED';
  shift.reviewedBy = user._id;
  shift.reviewedAt = new Date();
  shift.reviewNote = note ? String(note).trim() : undefined;
  await shift.save();

  await audit(user, 'SHIFT_REVIEWED', 'CashShift', shift._id, {
    variance: shift.variance,
    dayKey: dk,
  });
  emitStaffEvent({ type: 'billing.changed' });
  return shift;
}

export async function getShiftDetails(shiftId) {
  const shift = await CashShift.findById(shiftId)
    .populate('cashier', 'name role')
    .populate('closedBy', 'name')
    .populate('reviewedBy', 'name')
    .lean();
  if (!shift) throw new ApiError(404, 'الوردية غير موجودة');

  const [summary, payments, movements] = await Promise.all([
    computeShiftSummary(shift),
    Payment.find({ shift: shift._id })
      .populate('patient', 'fullName serialNumber')
      .populate('invoice', 'number')
      .sort({ createdAt: -1 })
      .lean(),
    CashMovement.find({ shift: shift._id }).sort({ createdAt: -1 }).lean(),
  ]);

  return { ...shift, summary, payments, movements };
}
