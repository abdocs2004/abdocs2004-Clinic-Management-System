import CashShift from '../models/CashShift.js';
import CashMovement from '../models/CashMovement.js';
import Payment from '../models/Payment.js';
import DayClosing from '../models/DayClosing.js';
import { emitStaffEvent } from './realtimeHub.js';
import { dayKey } from '../utils/clock.js';
import { fromCents, round2, toCents } from '../utils/money.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

// درج الموظف اليومي: يُنشأ تلقائيًا عند أول عملية مالية في اليوم (لا فتح/إغلاق يدوي).
// كل تعاملات الموظف (دفعات، استردادات، حركات نقدية) تُنسب لدرجه، وتُجمّع باسمه في التقارير.
export async function getOrCreateDailyDrawer(user) {
  const todayDk = dayKey(new Date());
  const open = await CashShift.findOne({ cashier: user._id, status: 'OPEN' });
  if (open && dayKey(new Date(open.openedAt)) === todayDk) return open.toObject();

  if (open) await autoCloseDrawer(open); // درج يوم سابق: يُقفل تلقائيًا

  await assertDayOpen(todayDk);
  try {
    const doc = await CashShift.create({
      cashier: user._id,
      employeeName: user.name,
      openingFloat: 0,
      status: 'OPEN',
    });
    return doc.toObject();
  } catch (err) {
    if (err.code === 11000) {
      const again = await CashShift.findOne({ cashier: user._id, status: 'OPEN' }).lean();
      if (again) return again;
    }
    throw err;
  }
}

// إقفال تلقائي لدرج (عند تغيّر اليوم أو عند الإقفال اليومي): النقدية الفعلية = المتوقعة، بدون فروقات.
export async function autoCloseDrawer(shiftDoc) {
  const summary = await computeShiftSummary(shiftDoc);
  shiftDoc.status = 'CLOSED';
  shiftDoc.closedAt = new Date();
  shiftDoc.expectedCash = summary.expectedCash;
  shiftDoc.countedCash = summary.expectedCash;
  shiftDoc.variance = 0;
  shiftDoc.closeNote = 'إقفال يومي تلقائي';
  shiftDoc.reviewStatus = 'APPROVED';
  shiftDoc.reviewedAt = new Date();
  await shiftDoc.save();
  return summary;
}

export async function getCurrentShift(user) {
  const shift = await getOrCreateDailyDrawer(user);
  const populated = { ...shift, cashier: { _id: user._id, name: user.name, role: user.role } };
  const summary = await computeShiftSummary(shift);
  return { ...populated, summary };
}

export async function assertDayOpen(dk) {
  const closed = await DayClosing.exists({ dayKey: dk, status: 'CLOSED' });
  if (closed) {
    throw Object.assign(
      new ApiError(409, `اليوم (${dk}) مُقفل محاسبيًا`),
      { code: 'DAY_CLOSED' }
    );
  }
}

export async function computeShiftSummary(shift) {
  const [payments, movements] = await Promise.all([
    Payment.find({ shift: shift._id }).lean(),
    CashMovement.find({ shift: shift._id }).lean(),
  ]);

  let cashPaymentsCents = 0;
  let cashRefundsCents = 0;
  let walletCents = 0;
  const walletByProviderCents = {};

  for (const p of payments) {
    const c = toCents(p.amount);
    if (p.method === 'CASH') {
      if (p.type === 'PAYMENT') cashPaymentsCents += c;
      else cashRefundsCents += c;
    } else {
      // أي طريقة غير النقد تُعدّ محفظة إلكترونية (يشمل السجلات القديمة قبل الترحيل)
      const signed = p.type === 'PAYMENT' ? c : -c;
      const provider = p.walletProvider || 'OTHER';
      walletCents += signed;
      walletByProviderCents[provider] = (walletByProviderCents[provider] || 0) + signed;
    }
  }

  let cashInCents = 0;
  let cashOutCents = 0;
  for (const m of movements) {
    const c = toCents(m.amount);
    if (m.type === 'CASH_IN') cashInCents += c;
    else cashOutCents += c;
  }

  const openingCents = toCents(shift.openingFloat || 0);
  const expectedCents = openingCents + cashPaymentsCents - cashRefundsCents + cashInCents - cashOutCents;

  return {
    openingFloat: fromCents(openingCents),
    cashPayments: fromCents(cashPaymentsCents),
    cashRefunds: fromCents(cashRefundsCents),
    cashIn: fromCents(cashInCents),
    cashOut: fromCents(cashOutCents),
    expectedCash: fromCents(expectedCents),
    walletTotal: fromCents(walletCents),
    walletByProvider: Object.fromEntries(
      Object.entries(walletByProviderCents).map(([k, v]) => [k, fromCents(v)])
    ),
    // إجمالي ما جمعه موظف الوردية (نقدي + محافظ) بعد خصم المردودات
    totalCollected: fromCents(cashPaymentsCents - cashRefundsCents + walletCents),
    paymentsCount: payments.length,
    movementsCount: movements.length,
  };
}

export async function addMovement(shiftId, { type, amount, reason, category }, user) {
  const shift = await CashShift.findById(shiftId);
  if (!shift) throw new ApiError(404, 'الوردية غير موجودة');
  if (shift.status !== 'OPEN') throw new ApiError(409, 'لا يمكن إضافة حركة لوردية مغلقة');
  if (String(shift.cashier) !== String(user._id)) {
    throw new ApiError(403, 'يمكن إضافة الحركات النقدية لورديتك المفتوحة فقط');
  }

  const amtCents = toCents(amount);
  if (amtCents <= 0) throw new ApiError(400, 'المبلغ يجب أن يكون أكبر من صفر');

  if (type === 'CASH_OUT') {
    const summary = await computeShiftSummary(shift);
    if (toCents(summary.expectedCash) - amtCents < 0) {
      throw new ApiError(400, 'لا يمكن أن يصبح النقد المتوقع في الدرج سالبًا');
    }
  }

  const mov = await CashMovement.create({
    shift: shift._id,
    type,
    amount: fromCents(amtCents),
    reason,
    category: category || undefined,
    createdBy: user._id,
  });

  await audit(user, 'CASH_MOVEMENT_ADDED', 'CashMovement', mov._id, {
    shiftId: String(shift._id),
    type,
    amount: mov.amount,
  });

  return mov;
}
