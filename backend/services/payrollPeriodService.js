import PayrollPeriod from '../models/PayrollPeriod.js';
import PayrollAdjustment from '../models/PayrollAdjustment.js';
import PayrollStatement from '../models/PayrollStatement.js';
import CompensationProfile from '../models/CompensationProfile.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { calculateDoctorPayroll, getMonthRange, buildVisitDoctorMap } from './payrollService.js';

export function escapeCsvCell(val) {
  let s = String(val ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function getOrCreatePeriod(month) {
  getMonthRange(month);
  let period = await PayrollPeriod.findOne({ month });
  if (!period) {
    period = await PayrollPeriod.create({ month, status: 'OPEN', revision: 1 });
  }
  const adjustments = await PayrollAdjustment.find({ period: period._id })
    .populate('doctor', 'name')
    .populate('createdBy', 'name')
    .sort({ createdAt: -1 })
    .lean();
  const statements = await PayrollStatement.find({ period: period._id, revision: period.revision })
    .populate('doctor', 'name email')
    .sort({ createdAt: -1 })
    .lean();
  return { period: period.toObject(), adjustments, statements };
}

export async function addAdjustment({ month, doctor, type, amountCents, reason }, actor) {
  const { period } = await getOrCreatePeriod(month);
  if (period.status === 'CLOSED') {
    throw new ApiError(409, 'لا يمكن إضافة تعديلات بعد إقفال الفترة', 'PERIOD_CLOSED');
  }
  const docUser = await User.findById(doctor).select('role').lean();
  if (!docUser || docUser.role !== 'DOCTOR') {
    throw new ApiError(400, 'المستخدم المحدد ليس طبيبًا', 'INVALID_DOCTOR');
  }
  const adj = await PayrollAdjustment.create({
    period: period._id,
    month,
    doctor,
    type,
    amountCents: Math.round(Number(amountCents)),
    reason,
    createdBy: actor._id,
  });
  return PayrollAdjustment.findById(adj._id).populate('doctor', 'name').lean();
}

export async function deleteAdjustment(id) {
  const adj = await PayrollAdjustment.findById(id);
  if (!adj) throw new ApiError(404, 'التعديل غير موجود', 'NOT_FOUND');
  const period = await PayrollPeriod.findById(adj.period).lean();
  if (period?.status === 'CLOSED') {
    throw new ApiError(409, 'لا يمكن حذف تعديل بعد إقفال الفترة', 'PERIOD_CLOSED');
  }
  await adj.deleteOne();
  return { deleted: true };
}

export function applyAdjustmentsToSummary(summary, adjustments = []) {
  let bonusCents = 0;
  let deductionCents = 0;
  for (const a of adjustments) {
    if (a.type === 'BONUS') bonusCents += a.amountCents;
    else deductionCents += a.amountCents; // ADVANCE or PENALTY
  }
  const netPayCents = summary.netPayCents + bonusCents - deductionCents;
  return {
    ...summary,
    bonusCents,
    adjustmentDeductionCents: -deductionCents,
    netPayCents,
    netPay: Number((netPayCents / 100).toFixed(2)),
  };
}

export async function closePeriod(month, actor) {
  const { start, end } = getMonthRange(month);
  let period = await PayrollPeriod.findOne({ month });
  if (!period) {
    period = await PayrollPeriod.create({ month, status: 'OPEN', revision: 1 });
  }
  if (period.status === 'CLOSED') {
    throw new ApiError(409, 'الفترة مقفلة بالفعل', 'ALREADY_CLOSED');
  }

  const [doctors, invoices, refunds, allAdjustments] = await Promise.all([
    User.find({ role: 'DOCTOR', active: { $ne: false } }).select('_id name').lean(),
    Invoice.find({ status: { $in: ['ISSUED', 'PAID'] }, issuedAt: { $gte: start, $lt: end } }).lean(),
    Payment.find({ type: 'REFUND', createdAt: { $gte: start, $lt: end } }).populate('invoice').lean(),
    PayrollAdjustment.find({ period: period._id }).lean(),
  ]);

  const visitDoctorMap = await buildVisitDoctorMap(invoices, refunds);
  const createdStatements = [];
  for (const doc of doctors) {
    const profile = await CompensationProfile.findOne({
      doctor: doc._id,
      effectiveFrom: { $lte: end },
    })
      .sort({ effectiveFrom: -1 })
      .lean();
    if (!profile) continue;

    const calc = calculateDoctorPayroll({ doctorId: doc._id, profile, invoices, refunds, visitDoctorMap });
    const docAdjustments = allAdjustments.filter((a) => String(a.doctor) === String(doc._id));
    const finalSummary = applyAdjustmentsToSummary(calc.summary, docAdjustments);

    const stmt = await PayrollStatement.create({
      period: period._id,
      month,
      revision: period.revision,
      doctor: doc._id,
      status: 'APPROVED',
      profileSnapshot: profile,
      summary: finalSummary,
      byCategory: calc.byCategory,
      lines: calc.lines,
      adjustments: docAdjustments,
      closedAt: new Date(),
      closedBy: actor._id,
    });
    createdStatements.push(stmt);
  }

  period.status = 'CLOSED';
  period.closedAt = new Date();
  period.closedBy = actor._id;
  await period.save();

  return { period: period.toObject(), statementsCount: createdStatements.length };
}

export async function reopenPeriod(month, reason, actor) {
  const period = await PayrollPeriod.findOne({ month });
  if (!period) throw new ApiError(404, 'الفترة غير موجودة', 'NOT_FOUND');
  if (period.status !== 'CLOSED') {
    throw new ApiError(409, 'الفترة غير مقفلة حاليًا', 'NOT_CLOSED');
  }
  period.status = 'REOPENED';
  period.revision += 1;
  period.reopenedAt = new Date();
  period.reopenedBy = actor._id;
  period.reopenReason = reason;
  await period.save();
  return period.toObject();
}

export async function listStatements({ month, doctorId, onlyApproved = false }) {
  const filter = {};
  if (month) filter.month = month;
  if (doctorId) filter.doctor = doctorId;
  if (onlyApproved) filter.status = 'APPROVED';
  return PayrollStatement.find(filter)
    .populate('doctor', 'name email')
    .sort({ month: -1, revision: -1 })
    .lean();
}

export async function getStatementById(id, { doctorIdOnly = null } = {}) {
  const stmt = await PayrollStatement.findById(id).populate('doctor', 'name email').lean();
  if (!stmt) throw new ApiError(404, 'الكشف غير موجود', 'NOT_FOUND');
  if (doctorIdOnly && (String(stmt.doctor?._id || stmt.doctor) !== String(doctorIdOnly) || stmt.status !== 'APPROVED')) {
    throw new ApiError(403, 'غير مصرح لك بعرض هذا الكشف', 'FORBIDDEN');
  }
  return stmt;
}

export function statementToCsv(stmt) {
  const header = ['النوع', 'الفاتورة', 'الفئة', 'الوصف', 'الأساس', 'النسبة %', 'المبلغ'];
  const rows = [header.map(escapeCsvCell).join(',')];
  for (const l of stmt.lines || []) {
    rows.push(
      [
        l.type,
        l.invoiceNumber || '',
        l.category,
        l.description || l.note || '',
        (Number(l.basisAmountCents || 0) / 100).toFixed(2),
        (Number(l.percentBp || 0) / 100).toFixed(2),
        (Number(l.amountCents || 0) / 100).toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  for (const a of stmt.adjustments || []) {
    const sign = a.type === 'BONUS' ? 1 : -1;
    rows.push(
      [
        a.type,
        '',
        'ADJUSTMENT',
        a.reason,
        '',
        '',
        ((sign * Number(a.amountCents || 0)) / 100).toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return '\uFEFF' + rows.join('\n');
}
