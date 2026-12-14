import Payment from '../models/Payment.js';
import CashShift from '../models/CashShift.js';
import Patient from '../models/Patient.js';
import mongoose from 'mongoose';
import { computeShiftSummary } from './shiftService.js';
import { getDayRangeUtc } from './dayClosingService.js';
import { startOfDay } from '../utils/clock.js';
import { fromCents } from '../utils/money.js';
import { safeSearchRegex } from '../utils/regex.js';
import { ApiError } from '../utils/apiError.js';

// قائمة مدفوعات المرضى مع الإجماليات. الاستقبال يرى مدفوعات اليوم فقط
// (افتراضيًا وردية الموظف الحالية)، والمحاسب والمدير يرون كل الفترات.
export async function listPayments(user, query = {}) {
  const isReception = user.role === 'RECEPTIONIST';
  const filter = {};
  let shiftDoc = null;

  let shiftParam = query.shift;
  if (!shiftParam && isReception) shiftParam = 'current';
  if (shiftParam === 'current') {
    shiftDoc = await CashShift.findOne({ cashier: user._id, status: 'OPEN' }).lean();
    if (shiftDoc) filter.shift = shiftDoc._id;
    else if (query.shift === 'current') return { items: [], totals: emptyTotals(), shift: null, meta: { page: 1, limit: 30, total: 0 } };
  } else if (shiftParam && shiftParam !== 'all') {
    if (!mongoose.isValidObjectId(shiftParam)) throw new ApiError(400, 'معرّف الوردية غير صالح');
    shiftDoc = await CashShift.findById(shiftParam).lean();
    if (!shiftDoc) throw new ApiError(404, 'الوردية غير موجودة');
    if (isReception && String(shiftDoc.cashier) !== String(user._id)) {
      throw new ApiError(403, 'يمكنك عرض مدفوعات ورديتك فقط');
    }
    filter.shift = shiftDoc._id;
  }

  const range = {};
  if (query.day) {
    const { start, end } = getDayRangeUtc(query.day);
    range.$gte = start;
    range.$lte = end;
  }
  if (isReception) {
    const today = startOfDay();
    if (!range.$gte || range.$gte < today) range.$gte = today;
  }
  if (range.$gte || range.$lte) filter.createdAt = range;

  if (query.method === 'CASH') filter.method = 'CASH';
  else if (query.method === 'WALLET') filter.method = { $ne: 'CASH' };
  if (query.provider) filter.walletProvider = String(query.provider);
  if (query.type === 'PAYMENT' || query.type === 'REFUND') filter.type = query.type;

  if (query.q) {
    const regex = safeSearchRegex(query.q);
    const patients = await Patient.find({ $or: [{ fullName: regex }, { serialNumber: regex }, { phone: regex }] }).select('_id').limit(200).lean();
    filter.patient = { $in: patients.map((p) => p._id) };
  }

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 30));

  const [items, total, grouped] = await Promise.all([
    Payment.find(filter)
      .populate('patient', 'fullName serialNumber phone')
      .populate('invoice', 'number')
      .populate('receivedBy', 'name')
      .populate('shift', 'employeeName openedAt status')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: filter },
      { $group: { _id: { method: '$method', provider: '$walletProvider', type: '$type' }, sum: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
  ]);

  const totals = emptyTotals();
  for (const g of grouped) {
    const sign = g._id.type === 'REFUND' ? -1 : 1;
    const cents = Math.round(g.sum * 100) * sign;
    totals.count += g.count;
    if (g._id.method === 'CASH') totals.cashCents += cents;
    else {
      totals.walletCents += cents;
      const key = g._id.provider || 'OTHER';
      totals.byProviderCents[key] = (totals.byProviderCents[key] || 0) + cents;
    }
  }

  return {
    items,
    totals: {
      cash: fromCents(totals.cashCents),
      wallet: fromCents(totals.walletCents),
      net: fromCents(totals.cashCents + totals.walletCents),
      count: totals.count,
      byProvider: Object.fromEntries(Object.entries(totals.byProviderCents).map(([k, v]) => [k, fromCents(v)])),
    },
    shift: shiftDoc ? { ...shiftDoc, summary: await computeShiftSummary(shiftDoc) } : null,
    meta: { page, limit, total },
  };
}

function emptyTotals() {
  return { cashCents: 0, walletCents: 0, byProviderCents: {}, count: 0 };
}
