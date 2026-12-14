import Invoice from '../models/Invoice.js';
import CashShift from '../models/CashShift.js';
import DayClosing from '../models/DayClosing.js';
import { getBillingConfig } from '../services/serviceCatalogService.js';
import { setSetting } from '../services/settingsService.js';
import { getDayRangeUtc } from '../services/dayClosingService.js';
import { employeesReport, employeeProfile } from '../services/employeeReportService.js';
import { computeShiftSummary } from '../services/shiftService.js';
import { getShiftDetails, reviewShift } from '../services/shiftReviewService.js';
import { closeDay, listClosingDays, previewClosing, reopenDay } from '../services/dayClosingService.js';
import { getAlerts } from '../services/accountingAlertsService.js';
import {
  buildCsv,
  dailyReport,
  discountsReport,
  outstandingReport,
  revenueReport,
  shiftsReport,
  voidsRefundsReport,
} from '../services/financeReportService.js';
import { dayKey } from '../utils/clock.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';

export const postReviewShift = asyncHandler(async (req, res) => {
  const shift = await reviewShift(req.params.id, req.body, req.user);
  res.json({ success: true, data: shift });
});

export const getShiftDetailsCtrl = asyncHandler(async (req, res) => {
  const data = await getShiftDetails(req.params.id);
  res.json({ success: true, data });
});

export const getClosingDaysCtrl = asyncHandler(async (req, res) => {
  const data = await listClosingDays();
  res.json({ success: true, data });
});

export const getClosingPreviewCtrl = asyncHandler(async (req, res) => {
  const data = await previewClosing(req.params.dayKey);
  res.json({ success: true, data });
});

export const postCloseDayCtrl = asyncHandler(async (req, res) => {
  const doc = await closeDay(req.params.dayKey, req.body, req.user);
  res.json({ success: true, data: doc });
});

export const postReopenDayCtrl = asyncHandler(async (req, res) => {
  const doc = await reopenDay(req.params.dayKey, req.body, req.user);
  res.json({ success: true, data: doc });
});

export const getClosingByDayCtrl = asyncHandler(async (req, res) => {
  const doc = await DayClosing.findOne({ dayKey: req.params.dayKey })
    .populate('closedBy', 'name')
    .populate('reopenedBy', 'name')
    .lean();
  if (!doc) throw new ApiError(404, 'لا يوجد إقفال مسجل لهذا اليوم');
  res.json({ success: true, data: doc });
});

export const getAccountingAlertsCtrl = asyncHandler(async (req, res) => {
  const alerts = await getAlerts();
  res.json({ success: true, data: alerts });
});

export const getAccountingDashboardCtrl = asyncHandler(async (req, res) => {
  const todayDk = dayKey(new Date());
  const [todaySummary, alerts, openShiftDocs, pendingShifts, recentInvoices] = await Promise.all([
    dailyReport(todayDk),
    getAlerts(),
    CashShift.find({ openedAt: { $gte: getDayRangeUtc(todayDk).start } }).populate('cashier', 'name').sort({ openedAt: -1 }).lean(),
    CashShift.find({ status: 'CLOSED', reviewStatus: 'PENDING' })
      .populate('cashier', 'name')
      .sort({ closedAt: -1 })
      .limit(10)
      .lean(),
    Invoice.find({ status: { $ne: 'VOID' } })
      .populate('patient', 'fullName serialNumber')
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const openShifts = await Promise.all(openShiftDocs.map(async (sh) => {
    const summary = await computeShiftSummary(sh);
    return {
      _id: sh._id,
      employeeName: sh.employeeName || sh.cashier?.name || '—',
      cashierName: sh.cashier?.name || '',
      openedAt: sh.openedAt,
      openingFloat: sh.openingFloat,
      expectedCash: summary.expectedCash,
      totalCollected: summary.totalCollected,
      cashPayments: summary.cashPayments,
      walletTotal: summary.walletTotal,
    };
  }));

  res.json({
    success: true,
    data: {
      today: todaySummary,
      openShiftsCount: openShiftDocs.length,
      openShifts,
      alerts,
      pendingShifts,
      recentInvoices,
    },
  });
});

export const getBillingConfigCtrl = asyncHandler(async (req, res) => {
  const cfg = await getBillingConfig();
  res.json({ success: true, data: cfg });
});

export const putBillingConfigCtrl = asyncHandler(async (req, res) => {
  const current = await getBillingConfig();
  const next = { ...current, ...req.body };
  await setSetting('billing.config', next, req.user._id);
  await audit(req.user, 'BILLING_CONFIG_UPDATED', 'Setting', null, next);
  res.json({ success: true, data: next });
});

async function sendCsv(res, req, filename, headers, rows, reportType, rangeMeta = {}) {
  await audit(req.user, 'REPORT_EXPORTED', 'FinanceReport', null, { reportType, ...rangeMeta });
  const csv = buildCsv(headers, rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(csv);
}

export const getDailyReportCtrl = asyncHandler(async (req, res) => {
  const day = req.query.day || dayKey(new Date());
  const data = await dailyReport(day);
  if (req.query.format === 'csv') {
    return sendCsv(
      res,
      req,
      `daily-${day}.csv`,
      ['اليوم', 'عدد الفواتير', 'المبيعات', 'الخصومات', 'المستحقات', 'نقدي', 'محافظ إلكترونية', 'صافي التحصيل'],
      [[data.dayKey, data.invoicesCount, data.sales, data.discounts, data.outstanding, data.collections.CASH, data.collections.WALLET, data.collections.net]],
      'daily',
      { day }
    );
  }
  res.json({ success: true, data });
});

export const getRevenueReportCtrl = asyncHandler(async (req, res) => {
  const today = dayKey(new Date());
  const from = req.query.from || today;
  const to = req.query.to || today;
  const basis = req.query.basis || 'sales';
  const groupBy = req.query.groupBy || 'day';
  const doctorBasis = req.query.doctorBasis || 'performed';
  const data = await revenueReport({ from, to, basis, groupBy, doctorBasis });
  if (req.query.format === 'csv') {
    return sendCsv(
      res,
      req,
      `revenue-${basis}-${from}-to-${to}.csv`,
      ['المجموعة', 'المبلغ'],
      [...data.groups.map((g) => [g.label, g.amount]), ['الإجمالي', data.total]],
      'revenue',
      { from, to, basis, groupBy }
    );
  }
  res.json({ success: true, data });
});

export const getOutstandingReportCtrl = asyncHandler(async (req, res) => {
  const data = await outstandingReport({ asOf: req.query.asOf });
  if (req.query.format === 'csv') {
    return sendCsv(
      res,
      req,
      `outstanding-${dayKey(new Date())}.csv`,
      ['رقم الفاتورة', 'المريض', 'الرقم الطبي', 'الإجمالي', 'المدفوع', 'المتبقي', 'العمر بالأيام'],
      data.items.map((it) => [it.number, it.patient?.fullName || '', it.patient?.serialNumber || '', it.total, it.paid, it.balance, it.ageDays]),
      'outstanding',
      { asOf: req.query.asOf || 'now' }
    );
  }
  res.json({ success: true, data });
});

export const getShiftsReportCtrl = asyncHandler(async (req, res) => {
  const today = dayKey(new Date());
  const from = req.query.from || today;
  const to = req.query.to || today;
  const data = await shiftsReport({ from, to });
  if (req.query.format === 'csv') {
    return sendCsv(
      res,
      req,
      `shifts-${from}-to-${to}.csv`,
      ['الكاشير', 'الحالة', 'الاعتماد', 'المتوقع', 'المعدود', 'الفرق'],
      data.items.map((s) => [s.cashierName, s.status, s.reviewStatus, s.expectedCash, s.countedCash ?? '', s.variance ?? '']),
      'shifts',
      { from, to }
    );
  }
  res.json({ success: true, data });
});

export const getDiscountsReportCtrl = asyncHandler(async (req, res) => {
  const today = dayKey(new Date());
  const from = req.query.from || today;
  const to = req.query.to || today;
  const data = await discountsReport({ from, to });
  if (req.query.format === 'csv') {
    return sendCsv(
      res,
      req,
      `discounts-${from}-to-${to}.csv`,
      ['رقم الفاتورة', 'المريض', 'الخصم', 'السبب', 'بواسطة'],
      data.items.map((d) => [d.number, d.patientName, d.discountTotal, d.reason, d.appliedBy]),
      'discounts',
      { from, to }
    );
  }
  res.json({ success: true, data });
});

export const getVoidsRefundsReportCtrl = asyncHandler(async (req, res) => {
  const today = dayKey(new Date());
  const from = req.query.from || today;
  const to = req.query.to || today;
  const data = await voidsRefundsReport({ from, to });
  if (req.query.format === 'csv') {
    const rows = [
      ...data.voids.map((v) => ['إلغاء فاتورة', v.number, v.amount, v.by, v.reason]),
      ...data.refunds.map((r) => ['استرداد', r.number, r.amount, r.by, r.reason]),
    ];
    return sendCsv(
      res,
      req,
      `voids-refunds-${from}-to-${to}.csv`,
      ['النوع', 'الرقم', 'المبلغ', 'المنفذ', 'السبب'],
      rows,
      'voids-refunds',
      { from, to }
    );
  }
  res.json({ success: true, data });
});

export const getEmployeesReportCtrl = asyncHandler(async (req, res) => {
  const data = await employeesReport({ from: req.query.from, to: req.query.to });
  res.json({ success: true, data });
});

export const getEmployeeProfileCtrl = asyncHandler(async (req, res) => {
  const data = await employeeProfile(req.params.id, { from: req.query.from, to: req.query.to });
  res.json({ success: true, data });
});

// موظف الاستقبال يرى ملفه فقط
export const getMyEmployeeProfileCtrl = asyncHandler(async (req, res) => {
  const data = await employeeProfile(String(req.user._id), { from: req.query.from, to: req.query.to });
  res.json({ success: true, data });
});
