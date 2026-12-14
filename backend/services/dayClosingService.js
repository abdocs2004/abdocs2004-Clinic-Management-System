import DayClosing from '../models/DayClosing.js';
import CashShift from '../models/CashShift.js';
import CashMovement from '../models/CashMovement.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import { computeShiftSummary, autoCloseDrawer } from './shiftService.js';
import { zonedTimeToUtc } from './backupScheduler.js';
import { dayKey } from '../utils/clock.js';
import { fromCents, toCents } from '../utils/money.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

export function getDayRangeUtc(dk) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dk || ''))) {
    throw new ApiError(400, 'صيغة اليوم يجب أن تكون YYYY-MM-DD');
  }
  const [y, m, d] = dk.split('-').map(Number);
  const start = zonedTimeToUtc({ year: y, month: m, day: d, hour: 0, minute: 0 });
  const endBase = zonedTimeToUtc({ year: y, month: m, day: d, hour: 23, minute: 59 });
  const end = new Date(endBase.getTime() + 59999);
  return { start, end };
}

export async function previewClosing(dk) {
  const { start, end } = getDayRangeUtc(dk);
  const todayDk = dayKey(new Date());
  const blockers = [];

  if (dk > todayDk) {
    blockers.push({ code: 'FUTURE_DAY', message: 'لا يمكن إقفال يوم مستقبلي' });
  }

  const existing = await DayClosing.findOne({ dayKey: dk }).lean();
  if (existing && existing.status === 'CLOSED') {
    blockers.push({ code: 'ALREADY_CLOSED', message: 'هذا اليوم مُقفل بالفعل' });
  }

  const shifts = await CashShift.find({ openedAt: { $gte: start, $lte: end } })
    .populate('cashier', 'name')
    .lean();

  const [invoices, voidedCount, paymentsByDay] = await Promise.all([
    Invoice.find({ status: { $in: ['ISSUED', 'PAID'] }, issuedAt: { $gte: start, $lte: end } }).lean(),
    Invoice.countDocuments({ status: 'VOID', issuedAt: { $gte: start, $lte: end } }),
    Payment.find({ createdAt: { $gte: start, $lte: end } }).lean(),
  ]);

  let invSubtotalCents = 0;
  let invDiscountCents = 0;
  let invNetCents = 0;
  for (const inv of invoices) {
    invSubtotalCents += toCents(inv.subtotal || 0);
    invDiscountCents += toCents(inv.discountTotal || 0);
    invNetCents += toCents(inv.total || 0);
  }

  const payTotals = { CASH: 0, WALLET: 0 };
  const refTotals = { CASH: 0, WALLET: 0 };
  for (const p of paymentsByDay) {
    const c = toCents(p.amount);
    const bucket = p.method === 'CASH' ? 'CASH' : 'WALLET';
    if (p.type === 'PAYMENT') payTotals[bucket] += c;
    else refTotals[bucket] += c;
  }

  let openingCents = 0;
  let expectedCents = 0;
  let countedCents = 0;
  let varianceCents = 0;
  let cashInCents = 0;
  const cashOutCat = { EXPENSE: 0, DEPOSIT: 0, OTHER: 0 };
  let shiftPaymentsTotalCents = 0;

  const perEmployee = [];
  for (const s of shifts) {
    const sum = await computeShiftSummary(s);
    perEmployee.push({
      userId: String(s.cashier?._id || s.cashier),
      name: s.cashier?.name || s.employeeName || '—',
      expectedCash: sum.expectedCash,
      cashPayments: sum.cashPayments,
      cashRefunds: sum.cashRefunds,
      cashIn: sum.cashIn,
      cashOut: sum.cashOut,
      walletTotal: sum.walletTotal,
      totalCollected: sum.totalCollected,
      paymentsCount: sum.paymentsCount,
    });
    openingCents += toCents(sum.openingFloat);
    expectedCents += toCents(sum.expectedCash);
    countedCents += toCents(s.countedCash ?? sum.expectedCash);
    varianceCents += toCents(s.variance || 0);
    cashInCents += toCents(sum.cashIn);
    shiftPaymentsTotalCents +=
      toCents(sum.cashPayments) - toCents(sum.cashRefunds) + toCents(sum.walletTotal);

    const movs = await CashMovement.find({ shift: s._id, type: 'CASH_OUT' }).lean();
    for (const m of movs) {
      const cat = m.category === 'EXPENSE' || m.category === 'DEPOSIT' ? m.category : 'OTHER';
      cashOutCat[cat] += toCents(m.amount);
    }
  }

  const dayCollectionsNetCents =
    payTotals.CASH + payTotals.WALLET - (refTotals.CASH + refTotals.WALLET);
  const reconcileWarning =
    shiftPaymentsTotalCents !== dayCollectionsNetCents
      ? 'يوجد فرق بين تحصيل ورديات اليوم وتحصيل اليوم بالتاريخ (قد توجد ورديات عابرة لمنتصف الليل)'
      : null;

  const snapshot = {
    invoices: {
      count: invoices.length,
      subtotal: fromCents(invSubtotalCents),
      discountTotal: fromCents(invDiscountCents),
      net: fromCents(invNetCents),
      voidedCount,
    },
    collections: {
      PAYMENT: {
        CASH: fromCents(payTotals.CASH),
        WALLET: fromCents(payTotals.WALLET),
      },
      REFUND: {
        CASH: fromCents(refTotals.CASH),
        WALLET: fromCents(refTotals.WALLET),
      },
      net: fromCents(dayCollectionsNetCents),
    },
    cash: {
      openingFloats: fromCents(openingCents),
      expected: fromCents(expectedCents),
      counted: fromCents(countedCents),
      variance: fromCents(varianceCents),
      cashIn: fromCents(cashInCents),
      cashOutByCategory: {
        EXPENSE: fromCents(cashOutCat.EXPENSE),
        DEPOSIT: fromCents(cashOutCat.DEPOSIT),
        OTHER: fromCents(cashOutCat.OTHER),
      },
    },
    perEmployee,
    shiftIds: shifts.map((s) => String(s._id)),
  };

  return {
    canClose: blockers.length === 0,
    blockers,
    snapshot,
    reconcileWarning,
  };
}

export async function closeDay(dk, { note }, user) {
  // الإقفال اليومي الواحد: يُقفل درج كل موظف تلقائيًا ثم تُحسب اللقطة النهائية
  const { start, end } = getDayRangeUtc(dk);
  const openDrawers = await CashShift.find({ status: 'OPEN', openedAt: { $gte: start, $lte: end } });
  for (const d of openDrawers) await autoCloseDrawer(d);
  const preview = await previewClosing(dk);
  if (!preview.canClose) {
    throw Object.assign(
      new ApiError(409, 'لا يمكن إقفال اليوم لوجود معوقات'),
      { code: 'CLOSING_BLOCKED', details: preview.blockers }
    );
  }

  const existing = await DayClosing.findOne({ dayKey: dk });
  if (existing && existing.status === 'REOPENED') {
    existing.status = 'CLOSED';
    existing.revision = (existing.revision || 1) + 1;
    existing.snapshot = preview.snapshot;
    existing.closedBy = user._id;
    existing.closedAt = new Date();
    existing.note = note || undefined;
    existing.history.push({ action: 'RECLOSED', at: new Date(), by: user._id, note });
    await existing.save();

    await audit(user, 'DAY_CLOSED', 'DayClosing', existing._id, {
      dayKey: dk,
      revision: existing.revision,
      netCollections: preview.snapshot.collections.net,
    });
    return existing;
  }

  try {
    const doc = await DayClosing.create({
      dayKey: dk,
      status: 'CLOSED',
      revision: 1,
      snapshot: preview.snapshot,
      closedBy: user._id,
      closedAt: new Date(),
      note: note || undefined,
      history: [{ action: 'CLOSED', at: new Date(), by: user._id, note }],
    });
    await audit(user, 'DAY_CLOSED', 'DayClosing', doc._id, {
      dayKey: dk,
      revision: 1,
      netCollections: preview.snapshot.collections.net,
    });
    return doc;
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(409, 'هذا اليوم مُقفل بالفعل');
    }
    throw err;
  }
}

export async function reopenDay(dk, { reason }, user) {
  const doc = await DayClosing.findOne({ dayKey: dk });
  if (!doc || doc.status !== 'CLOSED') {
    throw new ApiError(409, 'هذا اليوم غير مُقفل');
  }
  doc.status = 'REOPENED';
  doc.reopenedAt = new Date();
  doc.reopenedBy = user._id;
  doc.reopenReason = reason;
  doc.history.push({ action: 'REOPENED', at: new Date(), by: user._id, note: reason });
  await doc.save();

  await audit(user, 'DAY_REOPENED', 'DayClosing', doc._id, { dayKey: dk });
  return doc;
}

export async function listClosingDays() {
  const [shifts, closings] = await Promise.all([
    CashShift.find().select('openedAt status reviewStatus').lean(),
    DayClosing.find().sort({ dayKey: -1 }).lean(),
  ]);

  const byDay = new Map();
  for (const c of closings) {
    byDay.set(c.dayKey, {
      dayKey: c.dayKey,
      status: c.status,
      revision: c.revision,
      openShifts: 0,
      unreviewedShifts: 0,
    });
  }

  for (const s of shifts) {
    const dk = dayKey(new Date(s.openedAt));
    if (!byDay.has(dk)) {
      byDay.set(dk, { dayKey: dk, status: 'OPEN', revision: 0, openShifts: 0, unreviewedShifts: 0 });
    }
    const row = byDay.get(dk);
    if (s.status === 'OPEN') row.openShifts += 1;
    else if (s.reviewStatus !== 'APPROVED') row.unreviewedShifts += 1;
  }

  return Array.from(byDay.values()).sort((a, b) => b.dayKey.localeCompare(a.dayKey));
}
