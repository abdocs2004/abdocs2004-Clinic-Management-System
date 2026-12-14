import mongoose from 'mongoose';
import User from '../models/User.js';
import Visit from '../models/Visit.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import { getDayRangeUtc } from './dayClosingService.js';
import { dayKey } from '../utils/clock.js';
import { fromCents, toCents } from '../utils/money.js';
import { ApiError } from '../utils/apiError.js';

// تقارير موظفي الاستقبال: كل عملية تُنسب للمستخدم الذي نفّذها
// (تسجيل الزيارة: Visit.registeredBy، الفاتورة: issuedBy/createdBy، الدفع/الاسترداد: Payment.receivedBy).

function range(from, to) {
  const today = dayKey(new Date());
  const f = from || today;
  const t = to || f;
  const { start } = getDayRangeUtc(f);
  const { end } = getDayRangeUtc(t);
  return { from: f, to: t, start, end };
}

function paymentTotals(rows) {
  let cash = 0; let wallet = 0; let refundCash = 0; let refundWallet = 0; let count = 0;
  for (const r of rows) {
    const c = toCents(r.amount);
    const isCash = r.method === 'CASH';
    if (r.type === 'PAYMENT') { count += 1; if (isCash) cash += c; else wallet += c; }
    else if (isCash) refundCash += c; else refundWallet += c;
  }
  return {
    cash: fromCents(cash), wallet: fromCents(wallet),
    refunds: fromCents(refundCash + refundWallet),
    net: fromCents(cash + wallet - refundCash - refundWallet),
    netCash: fromCents(cash - refundCash),
    paymentsCount: count,
  };
}

export async function employeesReport({ from, to }) {
  const r = range(from, to);
  const [users, visitAgg, invAgg, pays] = await Promise.all([
    User.find({ role: 'RECEPTIONIST' }).select('name email active').sort({ name: 1 }).lean(),
    Visit.aggregate([
      { $match: { registeredBy: { $exists: true }, createdAt: { $gte: r.start, $lte: r.end } } },
      { $group: { _id: { u: '$registeredBy', t: '$visitType' }, n: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      { $match: { status: { $in: ['ISSUED', 'PAID'] }, issuedAt: { $gte: r.start, $lte: r.end } } },
      { $group: { _id: { $ifNull: ['$issuedBy', '$createdBy'] }, n: { $sum: 1 }, total: { $sum: '$total' } } },
    ]),
    Payment.find({ createdAt: { $gte: r.start, $lte: r.end } }).select('receivedBy type method amount').lean(),
  ]);

  const byUser = new Map();
  const ensure = (id) => {
    const k = String(id);
    if (!byUser.has(k)) byUser.set(k, { userId: k, visits: 0, consultations: 0, followUps: 0, invoicesCount: 0, invoicesTotal: 0, pays: [] });
    return byUser.get(k);
  };
  users.forEach((u) => ensure(u._id));
  for (const v of visitAgg) {
    const e = ensure(v._id.u); e.visits += v.n;
    if (v._id.t === 'FOLLOW_UP') e.followUps += v.n; else e.consultations += v.n;
  }
  for (const i of invAgg) { if (!i._id) continue; const e = ensure(i._id); e.invoicesCount += i.n; e.invoicesTotal = fromCents(toCents(i.total)); }
  for (const p of pays) ensure(p.receivedBy).pays.push(p);

  const extraUsers = await User.find({ _id: { $in: [...byUser.keys()].filter((k) => !users.some((u) => String(u._id) === k)) } }).select('name email active role').lean();
  const all = [...users, ...extraUsers];
  const rows = all.map((u) => {
    const e = byUser.get(String(u._id));
    const { pays: ps, ...rest } = e;
    return { ...rest, name: u.name, email: u.email, active: u.active, role: u.role || 'RECEPTIONIST', ...paymentTotals(ps) };
  }).filter((x) => x.role === 'RECEPTIONIST' || x.visits || x.invoicesCount || x.paymentsCount);
  const totals = rows.reduce((t, x) => ({
    visits: t.visits + x.visits, invoicesCount: t.invoicesCount + x.invoicesCount,
    cash: fromCents(toCents(t.cash) + toCents(x.cash)), wallet: fromCents(toCents(t.wallet) + toCents(x.wallet)),
    net: fromCents(toCents(t.net) + toCents(x.net)),
  }), { visits: 0, invoicesCount: 0, cash: 0, wallet: 0, net: 0 });
  return { from: r.from, to: r.to, employees: rows, totals };
}

export async function employeeProfile(userId, { from, to }) {
  if (!mongoose.isValidObjectId(userId)) throw new ApiError(400, 'معرّف الموظف غير صالح');
  const user = await User.findById(userId).select('name email role active').lean();
  if (!user) throw new ApiError(404, 'الموظف غير موجود');
  const r = range(from, to);
  const uid = new mongoose.Types.ObjectId(userId);

  const [visits, invoices, payments] = await Promise.all([
    Visit.find({ registeredBy: uid, createdAt: { $gte: r.start, $lte: r.end } })
      .populate('patient', 'fullName serialNumber').populate('specialty', 'name').populate('doctor', 'name')
      .sort({ createdAt: -1 }).lean(),
    Invoice.find({ status: { $in: ['ISSUED', 'PAID'] }, issuedAt: { $gte: r.start, $lte: r.end }, $or: [{ issuedBy: uid }, { issuedBy: { $exists: false }, createdBy: uid }] })
      .populate('patient', 'fullName serialNumber').select('number total paidTotal balance status issuedAt patient visit').sort({ issuedAt: -1 }).lean(),
    Payment.find({ receivedBy: uid, createdAt: { $gte: r.start, $lte: r.end } })
      .populate('patient', 'fullName serialNumber').populate('invoice', 'number').sort({ createdAt: -1 }).lean(),
  ]);

  const bySpecialty = {};
  for (const v of visits) {
    const name = v.specialty?.name || '—';
    const row = (bySpecialty[name] ||= { specialty: name, consultations: 0, followUps: 0 });
    if (v.visitType === 'FOLLOW_UP') row.followUps += 1; else row.consultations += 1;
  }
  const byDay = {};
  for (const p of payments) {
    const dk = dayKey(new Date(p.createdAt));
    const row = (byDay[dk] ||= { day: dk, rows: [] });
    row.rows.push(p);
  }
  const invTotal = invoices.reduce((s, i) => s + toCents(i.total), 0);
  return {
    employee: user, from: r.from, to: r.to,
    summary: {
      visits: visits.length,
      consultations: visits.filter((v) => v.visitType !== 'FOLLOW_UP').length,
      followUps: visits.filter((v) => v.visitType === 'FOLLOW_UP').length,
      invoicesCount: invoices.length, invoicesTotal: fromCents(invTotal),
      ...paymentTotals(payments),
    },
    bySpecialty: Object.values(bySpecialty),
    byDay: Object.values(byDay).map((d) => ({ day: d.day, ...paymentTotals(d.rows) })).sort((a, b) => b.day.localeCompare(a.day)),
    visits: visits.slice(0, 200), invoices: invoices.slice(0, 200), payments: payments.slice(0, 200),
  };
}
