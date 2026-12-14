import PayrollPeriod from '../models/PayrollPeriod.js';
import PayrollStatement from '../models/PayrollStatement.js';
import { getOrCreateDailyDrawer } from './shiftService.js';
import CashMovement from '../models/CashMovement.js';
import { fromCents } from '../utils/money.js';
import { ApiError } from '../utils/apiError.js';
import { escapeCsvCell } from './payrollPeriodService.js';

export function computePayoutStatus(netPayCents, paidCents) {
  if (paidCents <= 0) return 'UNPAID';
  if (paidCents >= netPayCents) return 'PAID';
  return 'PARTIAL';
}

export async function payPayrollStatement(statementId, { amountCents, idempotencyKey }, actor) {
  const stmt = await PayrollStatement.findById(statementId);
  if (!stmt) throw new ApiError(404, 'الكشف غير موجود', 'NOT_FOUND');

  const period = await PayrollPeriod.findById(stmt.period).lean();
  if (!period || period.status !== 'CLOSED' || stmt.status !== 'APPROVED') {
    throw new ApiError(409, 'لا يمكن صرف راتب إلا لكشف معتمد في فترة مقفلة', 'PERIOD_NOT_CLOSED');
  }

  if (idempotencyKey) {
    const dup = (stmt.payouts || []).find((p) => p.idempotencyKey === idempotencyKey);
    if (dup) {
      return PayrollStatement.findById(stmt._id).populate('doctor', 'name email').lean();
    }
  }

  const netPayCents = Math.max(0, Number(stmt.summary?.netPayCents || 0));
  const currentPaid = Number(stmt.paidCents || 0);
  const remaining = netPayCents - currentPaid;
  const payCents = Math.round(Number(amountCents));

  if (payCents <= 0 || payCents > remaining) {
    throw new ApiError(400, `المبلغ المطلوب (${fromCents(payCents)}) يتجاوز المتبقي (${fromCents(remaining)})`, 'OVERPAY_NOT_ALLOWED');
  }

  const openShift = await getOrCreateDailyDrawer(actor); // درج المستخدم اليومي (تلقائي)

  const movement = await CashMovement.create({
    shift: openShift._id,
    type: 'CASH_OUT',
    amount: fromCents(payCents),
    reason: `صرف راتب طبيب — ${stmt.month}`,
    createdBy: actor._id,
  });

  stmt.payouts.push({
    amountCents: payCents,
    shiftId: openShift._id,
    cashMovementId: movement._id,
    idempotencyKey: idempotencyKey || undefined,
    paidBy: actor._id,
    paidAt: new Date(),
  });
  stmt.paidCents = currentPaid + payCents;
  stmt.payoutStatus = computePayoutStatus(netPayCents, stmt.paidCents);
  await stmt.save();

  return PayrollStatement.findById(stmt._id).populate('doctor', 'name email').lean();
}

export async function getPayrollReport({ fromMonth, toMonth, doctorId }) {
  const filter = { status: 'APPROVED' };
  if (doctorId) filter.doctor = doctorId;
  if (fromMonth || toMonth) {
    filter.month = {};
    if (fromMonth) filter.month.$gte = fromMonth;
    if (toMonth) filter.month.$lte = toMonth;
  }

  const statements = await PayrollStatement.find(filter)
    .populate('doctor', 'name email')
    .sort({ month: -1, revision: -1 })
    .lean();

  let totalNetCents = 0;
  let totalPaidCents = 0;
  for (const s of statements) {
    totalNetCents += Number(s.summary?.netPayCents || 0);
    totalPaidCents += Number(s.paidCents || 0);
  }

  return {
    totals: {
      count: statements.length,
      totalNetCents,
      totalPaidCents,
      totalRemainingCents: Math.max(0, totalNetCents - totalPaidCents),
    },
    statements,
  };
}

export function payrollReportToCsv(report) {
  const header = ['الشهر', 'الطبيب', 'الإصدار', 'الأساسي', 'العمولات', 'الصافي', 'المصروف', 'المتبقي', 'حالة الصرف'];
  const rows = [header.map(escapeCsvCell).join(',')];
  for (const s of report.statements || []) {
    const net = Number(s.summary?.netPayCents || 0);
    const paid = Number(s.paidCents || 0);
    rows.push(
      [
        s.month,
        s.doctor?.name || '',
        s.revision,
        fromCents(s.summary?.baseSalaryCents || 0),
        fromCents(s.summary?.grossCommissionCents || 0),
        fromCents(net),
        fromCents(paid),
        fromCents(Math.max(0, net - paid)),
        s.payoutStatus || 'UNPAID',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return '\uFEFF' + rows.join('\n');
}
