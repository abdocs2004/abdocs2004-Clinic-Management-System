import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import CashShift from '../models/CashShift.js';
import CashMovement from '../models/CashMovement.js';
import User from '../models/User.js';
import { getDayRangeUtc } from './dayClosingService.js';
import { computeShiftSummary } from './shiftService.js';
import { dayKey } from '../utils/clock.js';
import { fromCents, toCents } from '../utils/money.js';
import { ApiError } from '../utils/apiError.js';
import { methodLabel } from '../config/paymentMethods.js';

function paymentLabelForKey(key) {
  if (key === 'CASH') return methodLabel('CASH');
  return methodLabel('WALLET', key.split(':')[1] === 'OTHER' ? undefined : key.split(':')[1]);
}

function parseDateRange(fromStr, toStr) {
  const { start } = getDayRangeUtc(fromStr);
  const { end } = getDayRangeUtc(toStr);
  if (start > end) throw new ApiError(400, 'تاريخ البداية يجب أن لا يتجاوز تاريخ النهاية');
  const days = Math.ceil((end - start) / 86400000);
  if (days > 366) throw new ApiError(400, 'المدى الأقصى للتقرير هو 366 يومًا');
  return { start, end };
}

export function sanitizeCsvCell(val) {
  if (val === null || val === undefined) return '';
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildCsv(headers, rows) {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(sanitizeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function dailyReport(dayStr) {
  const dk = dayStr || dayKey(new Date());
  const { start, end } = getDayRangeUtc(dk);

  const [invoices, payments, shifts] = await Promise.all([
    Invoice.find({ status: { $in: ['ISSUED', 'PAID'] }, issuedAt: { $gte: start, $lte: end } }).lean(),
    Payment.find({ createdAt: { $gte: start, $lte: end } }).lean(),
    CashShift.find({ openedAt: { $gte: start, $lte: end } }).populate('cashier', 'name').lean(),
  ]);

  let salesCents = 0;
  let discountCents = 0;
  let outstandingCents = 0;
  for (const inv of invoices) {
    const totalC = toCents(inv.total || 0);
    const refC = toCents(inv.refundedTotal || 0);
    const factor = totalC > 0 ? Math.max(0, 1 - Math.min(1, refC / totalC)) : 1;
    salesCents += Math.round(totalC * factor);
    discountCents += toCents(inv.discountTotal || 0);
    outstandingCents += Math.max(0, toCents(inv.balance || 0));
  }

  const collections = { CASH: 0, WALLET: 0, net: 0 };
  for (const p of payments) {
    const c = toCents(p.amount) * (p.type === 'REFUND' ? -1 : 1);
    collections[p.method === 'CASH' ? 'CASH' : 'WALLET'] += c;
    collections.net += c;
  }

  const cashOutByCategory = { EXPENSE: 0, DEPOSIT: 0, OTHER: 0 };
  for (const s of shifts) {
    const movs = await CashMovement.find({ shift: s._id, type: 'CASH_OUT' }).lean();
    for (const m of movs) {
      const cat = m.category === 'EXPENSE' || m.category === 'DEPOSIT' ? m.category : 'OTHER';
      cashOutByCategory[cat] += toCents(m.amount);
    }
  }

  return {
    dayKey: dk,
    invoicesCount: invoices.length,
    sales: fromCents(salesCents),
    discounts: fromCents(discountCents),
    outstanding: fromCents(outstandingCents),
    collections: {
      CASH: fromCents(collections.CASH),
      WALLET: fromCents(collections.WALLET),
      net: fromCents(collections.net),
    },
    shiftsCount: shifts.length,
    cashOutByCategory: {
      EXPENSE: fromCents(cashOutByCategory.EXPENSE),
      DEPOSIT: fromCents(cashOutByCategory.DEPOSIT),
      OTHER: fromCents(cashOutByCategory.OTHER),
    },
  };
}

export async function revenueReport({ from, to, basis = 'sales', groupBy = 'day', doctorBasis = 'performed' }) {
  const { start, end } = parseDateRange(from, to);

  if (basis === 'collections') {
    if (!['day', 'month', 'method'].includes(groupBy)) {
      throw new ApiError(400, 'التجميع في أساس التحصيل يدعم day وmonth وmethod فقط');
    }
    const payments = await Payment.find({ createdAt: { $gte: start, $lte: end } }).lean();
    const map = new Map();
    let totalCents = 0;

    for (const p of payments) {
      const c = toCents(p.amount) * (p.type === 'REFUND' ? -1 : 1);
      totalCents += c;
      let key;
      if (groupBy === 'method') key = p.method === 'CASH' ? 'CASH' : `WALLET:${p.walletProvider || 'OTHER'}`;
      else if (groupBy === 'month') key = dayKey(new Date(p.createdAt)).slice(0, 7);
      else key = dayKey(new Date(p.createdAt));

      map.set(key, (map.get(key) || 0) + c);
    }

    const groups = Array.from(map.entries())
      .map(([key, cents]) => ({
        key,
        label: groupBy === 'method' ? paymentLabelForKey(key) : key,
        amount: fromCents(cents),
      }))
      .sort((a, b) => a.key.localeCompare(b.key));

    return { basis, groupBy, total: fromCents(totalCents), groups };
  }

  // basis === 'sales'
  const invoices = await Invoice.find({
    status: { $in: ['ISSUED', 'PAID'] },
    issuedAt: { $gte: start, $lte: end },
  }).lean();

  const doctorIds = new Set();
  for (const inv of invoices) {
    for (const l of inv.lines || []) {
      const dId = doctorBasis === 'ordered' ? l.orderedBy : l.performedBy;
      if (dId) doctorIds.add(String(dId));
    }
  }
  const doctors = doctorIds.size
    ? await User.find({ _id: { $in: Array.from(doctorIds) } }).select('name').lean()
    : [];
  const docNameMap = new Map(doctors.map((d) => [String(d._id), d.name]));

  const map = new Map();
  let totalCents = 0;

  for (const inv of invoices) {
    const invTotalC = toCents(inv.total || 0);
    const refC = toCents(inv.refundedTotal || 0);
    const factor = invTotalC > 0 ? Math.max(0, 1 - Math.min(1, refC / invTotalC)) : 1;

    const lineNets = (inv.lines || []).map((l) => Math.round(toCents(l.net || 0) * factor));
    const invAllocatedSum = lineNets.reduce((s, x) => s + x, 0);
    const invTargetSum = Math.round(invTotalC * factor);
    if (lineNets.length > 0 && invAllocatedSum !== invTargetSum) {
      lineNets[0] += invTargetSum - invAllocatedSum;
    }

    (inv.lines || []).forEach((l, idx) => {
      const c = lineNets[idx];
      totalCents += c;
      let key;
      let label;
      if (groupBy === 'category') {
        key = l.category || 'OTHER';
        label = key;
      } else if (groupBy === 'doctor') {
        const dId = doctorBasis === 'ordered' ? l.orderedBy : l.performedBy;
        key = dId ? String(dId) : 'UNASSIGNED';
        label = dId ? (docNameMap.get(String(dId)) || 'طبيب') : 'غير محدد';
      } else if (groupBy === 'month') {
        key = dayKey(new Date(inv.issuedAt)).slice(0, 7);
        label = key;
      } else {
        key = dayKey(new Date(inv.issuedAt));
        label = key;
      }
      const prev = map.get(key) || { key, label, cents: 0 };
      prev.cents += c;
      map.set(key, prev);
    });
  }

  const groups = Array.from(map.values())
    .map((g) => ({ key: g.key, label: g.label, amount: fromCents(g.cents) }))
    .sort((a, b) => a.key.localeCompare(b.key));

  return { basis, groupBy, doctorBasis, total: fromCents(totalCents), groups };
}

export async function outstandingReport({ asOf } = {}) {
  const refDate = asOf ? getDayRangeUtc(asOf).end : new Date();
  const refDayKey = dayKey(refDate);
  const refMs = new Date(`${refDayKey}T00:00:00Z`).getTime();

  const invoices = await Invoice.find({
    status: 'ISSUED',
    balance: { $gt: 0 },
    issuedAt: { $lte: refDate },
  })
    .populate('patient', 'fullName serialNumber')
    .sort({ issuedAt: 1 })
    .lean();

  const buckets = { '0-7': 0, '8-30': 0, '31-60': 0, '60+': 0 };
  let totalBalanceCents = 0;

  const items = invoices.map((inv) => {
    const issDk = dayKey(new Date(inv.issuedAt));
    const ageDays = Math.max(0, Math.round((refMs - new Date(`${issDk}T00:00:00Z`).getTime()) / 86400000));
    const balC = toCents(inv.balance || 0);
    totalBalanceCents += balC;
    if (ageDays <= 7) buckets['0-7'] += balC;
    else if (ageDays <= 30) buckets['8-30'] += balC;
    else if (ageDays <= 60) buckets['31-60'] += balC;
    else buckets['60+'] += balC;

    return {
      invoiceId: String(inv._id),
      number: inv.number,
      issuedAt: inv.issuedAt,
      patient: inv.patient ? { fullName: inv.patient.fullName, serialNumber: inv.patient.serialNumber } : null,
      total: inv.total,
      paid: fromCents(toCents(inv.paidTotal || 0) - toCents(inv.refundedTotal || 0)),
      balance: inv.balance,
      ageDays,
    };
  });

  return {
    totalBalance: fromCents(totalBalanceCents),
    buckets: {
      '0-7': fromCents(buckets['0-7']),
      '8-30': fromCents(buckets['8-30']),
      '31-60': fromCents(buckets['31-60']),
      '60+': fromCents(buckets['60+']),
    },
    items,
  };
}

export async function shiftsReport({ from, to }) {
  const { start, end } = parseDateRange(from, to);
  const shifts = await CashShift.find({ openedAt: { $gte: start, $lte: end } })
    .populate('cashier', 'name')
    .sort({ openedAt: -1 })
    .lean();

  const cashierMap = new Map();
  const items = [];

  for (const s of shifts) {
    const sum = await computeShiftSummary(s);
    const variance = s.status === 'CLOSED' ? (s.variance || 0) : 0;
    const varC = toCents(variance);
    const cId = String(s.cashier?._id || s.cashier);
    const cName = s.cashier?.name || 'كاشير';

    if (!cashierMap.has(cId)) {
      cashierMap.set(cId, { cashierId: cId, cashierName: cName, shiftsCount: 0, varianceSumCents: 0, nonZeroCount: 0 });
    }
    const cRow = cashierMap.get(cId);
    cRow.shiftsCount += 1;
    cRow.varianceSumCents += varC;
    if (varC !== 0) cRow.nonZeroCount += 1;

    items.push({
      shiftId: String(s._id),
      cashierName: cName,
      openedAt: s.openedAt,
      closedAt: s.closedAt,
      status: s.status,
      reviewStatus: s.reviewStatus,
      expectedCash: s.status === 'CLOSED' ? s.expectedCash : sum.expectedCash,
      countedCash: s.countedCash ?? null,
      variance: s.status === 'CLOSED' ? variance : null,
    });
  }

  const byCashier = Array.from(cashierMap.values()).map((c) => ({
    cashierName: c.cashierName,
    shiftsCount: c.shiftsCount,
    varianceSum: fromCents(c.varianceSumCents),
    avgVariance: fromCents(Math.round(c.varianceSumCents / c.shiftsCount)),
    nonZeroCount: c.nonZeroCount,
  }));

  return { items, byCashier };
}

export async function discountsReport({ from, to }) {
  const { start, end } = parseDateRange(from, to);
  const invoices = await Invoice.find({
    status: { $in: ['ISSUED', 'PAID'] },
    issuedAt: { $gte: start, $lte: end },
    discountTotal: { $gt: 0 },
  })
    .populate('discount.appliedBy', 'name')
    .populate('patient', 'fullName serialNumber')
    .sort({ issuedAt: -1 })
    .lean();

  const byStaff = new Map();
  let totalDiscountCents = 0;

  const items = invoices.map((inv) => {
    const dC = toCents(inv.discountTotal || 0);
    totalDiscountCents += dC;
    const sId = String(inv.discount?.appliedBy?._id || 'UNKNOWN');
    const sName = inv.discount?.appliedBy?.name || 'غير محدد';
    if (!byStaff.has(sId)) {
      byStaff.set(sId, { staffName: sName, count: 0, sumCents: 0, maxCents: 0 });
    }
    const st = byStaff.get(sId);
    st.count += 1;
    st.sumCents += dC;
    if (dC > st.maxCents) st.maxCents = dC;

    return {
      number: inv.number,
      issuedAt: inv.issuedAt,
      patientName: inv.patient?.fullName || '',
      discountTotal: inv.discountTotal,
      reason: inv.discount?.reason || '',
      appliedBy: sName,
    };
  });

  return {
    totalDiscount: fromCents(totalDiscountCents),
    byStaff: Array.from(byStaff.values()).map((s) => ({
      staffName: s.staffName,
      count: s.count,
      total: fromCents(s.sumCents),
      maxDiscount: fromCents(s.maxCents),
    })),
    items,
  };
}

export async function voidsRefundsReport({ from, to }) {
  const { start, end } = parseDateRange(from, to);

  const [voids, refunds] = await Promise.all([
    Invoice.find({ status: 'VOID', voidedAt: { $gte: start, $lte: end } })
      .populate('voidedBy', 'name')
      .sort({ voidedAt: -1 })
      .lean(),
    Payment.find({ type: 'REFUND', createdAt: { $gte: start, $lte: end } })
      .populate('receivedBy', 'name')
      .populate('invoice', 'number')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return {
    voids: voids.map((v) => ({
      number: v.number || 'مسودة',
      amount: v.total,
      voidedAt: v.voidedAt,
      by: v.voidedBy?.name || '—',
      reason: v.voidReason || '',
    })),
    refunds: refunds.map((r) => ({
      number: r.number,
      invoiceNumber: r.invoice?.number || '—',
      amount: r.amount,
      method: methodLabel(r.method, r.walletProvider),
      at: r.createdAt,
      by: r.receivedBy?.name || '—',
      reason: r.reason || '',
    })),
  };
}
