import { asyncHandler } from '../utils/asyncHandler.js';
import { audit } from '../utils/audit.js';
import User from '../models/User.js';
import {
  listProfiles,
  getProfileById,
  createProfile,
  updateProfile,
} from '../services/payrollProfileService.js';
import { previewDoctorPayroll } from '../services/payrollService.js';
import {
  getOrCreatePeriod,
  addAdjustment,
  deleteAdjustment,
  closePeriod,
  reopenPeriod,
  listStatements,
  getStatementById,
  statementToCsv,
} from '../services/payrollPeriodService.js';
import {
  payPayrollStatement,
  getPayrollReport,
  payrollReportToCsv,
} from '../services/payrollPayoutService.js';

export const list = asyncHandler(async (req, res) => {
  const { doctor, page, limit } = req.query;
  const result = await listProfiles({ doctor, page, limit });
  res.json({ success: true, data: result.items, meta: result.meta });
});

export const getOne = asyncHandler(async (req, res) => {
  const profile = await getProfileById(req.params.id);
  res.json({ success: true, data: profile });
});

export const create = asyncHandler(async (req, res) => {
  const profile = await createProfile(req.body, req.user);
  await audit(req, 'COMPENSATION_PROFILE_CREATED', 'CompensationProfile', profile._id, {
    doctor: profile.doctor?._id || profile.doctor,
    effectiveFrom: profile.effectiveFrom,
  });
  res.status(201).json({ success: true, data: profile });
});

export const update = asyncHandler(async (req, res) => {
  const profile = await updateProfile(req.params.id, req.body, req.user);
  res.json({ success: true, data: profile });
});

export const listDoctors = asyncHandler(async (req, res) => {
  const doctors = await User.find({ role: 'DOCTOR', active: { $ne: false } })
    .select('name email specialty')
    .sort({ name: 1 })
    .lean();
  res.json({ success: true, data: doctors });
});

export const preview = asyncHandler(async (req, res) => {
  const { doctor, month } = req.query;
  const result = await previewDoctorPayroll({ doctorId: doctor, month });
  res.json({ success: true, data: result });
});

export const getPeriod = asyncHandler(async (req, res) => {
  const result = await getOrCreatePeriod(req.params.month);
  res.json({ success: true, data: result });
});

export const createAdjustment = asyncHandler(async (req, res) => {
  const adj = await addAdjustment(req.body, req.user);
  await audit(req, 'PAYROLL_ADJUSTMENT_CREATED', 'PayrollAdjustment', adj._id, {
    month: adj.month,
    doctor: adj.doctor?._id || adj.doctor,
    type: adj.type,
    amountCents: adj.amountCents,
  });
  res.status(201).json({ success: true, data: adj });
});

export const removeAdjustment = asyncHandler(async (req, res) => {
  const result = await deleteAdjustment(req.params.id);
  await audit(req, 'PAYROLL_ADJUSTMENT_DELETED', 'PayrollAdjustment', req.params.id);
  res.json({ success: true, data: result });
});

export const closePayrollPeriod = asyncHandler(async (req, res) => {
  const result = await closePeriod(req.params.month, req.user);
  await audit(req, 'PAYROLL_PERIOD_CLOSED', 'PayrollPeriod', result.period._id, {
    month: req.params.month,
    revision: result.period.revision,
    statementsCount: result.statementsCount,
  });
  res.json({ success: true, data: result });
});

export const reopenPayrollPeriod = asyncHandler(async (req, res) => {
  const period = await reopenPeriod(req.params.month, req.body.reason, req.user);
  await audit(req, 'PAYROLL_PERIOD_REOPENED', 'PayrollPeriod', period._id, {
    month: req.params.month,
    revision: period.revision,
    reason: req.body.reason,
  });
  res.json({ success: true, data: period });
});

export const listAllStatements = asyncHandler(async (req, res) => {
  const { month, doctor } = req.query;
  const items = await listStatements({ month, doctorId: doctor });
  res.json({ success: true, data: items });
});

export const getMyStatements = asyncHandler(async (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const [statements, preview] = await Promise.all([
    listStatements({ doctorId: req.user._id, onlyApproved: true }),
    previewDoctorPayroll({ doctorId: req.user._id, month }).catch(() => null),
  ]);
  res.json({ success: true, data: { statements, preview, month } });
});

export const getStatement = asyncHandler(async (req, res) => {
  const doctorIdOnly = req.user.role === 'DOCTOR' ? req.user._id : null;
  const stmt = await getStatementById(req.params.id, { doctorIdOnly });
  res.json({ success: true, data: stmt });
});

export const exportStatementCsv = asyncHandler(async (req, res) => {
  const doctorIdOnly = req.user.role === 'DOCTOR' ? req.user._id : null;
  const stmt = await getStatementById(req.params.id, { doctorIdOnly });
  const csv = statementToCsv(stmt);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="payroll-${stmt.month}-rev${stmt.revision}.csv"`);
  res.send(csv);
});

export const payStatement = asyncHandler(async (req, res) => {
  const stmt = await payPayrollStatement(req.params.id, req.body, req.user);
  await audit(req, 'PAYROLL_STATEMENT_PAID', 'PayrollStatement', stmt._id, {
    month: stmt.month,
    amountCents: req.body.amountCents,
    payoutStatus: stmt.payoutStatus,
  });
  res.json({ success: true, data: stmt });
});

export const getReport = asyncHandler(async (req, res) => {
  const { fromMonth, toMonth, doctor } = req.query;
  const report = await getPayrollReport({ fromMonth, toMonth, doctorId: doctor });
  res.json({ success: true, data: report });
});

export const exportReportCsv = asyncHandler(async (req, res) => {
  const { fromMonth, toMonth, doctor } = req.query;
  const report = await getPayrollReport({ fromMonth, toMonth, doctorId: doctor });
  const csv = payrollReportToCsv(report);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="payroll-report.csv"');
  res.send(csv);
});
