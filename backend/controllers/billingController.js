import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import CashShift from '../models/CashShift.js';
import CashMovement from '../models/CashMovement.js';
import {
  createService,
  getBillingConfig,
  listServices,
  setDoctorPrices,
  updateService,
} from '../services/serviceCatalogService.js';
import {
  addInvoiceLine,
  applyDiscount,
  createInvoiceForVisit,
  createManualInvoice,
  issueInvoice,
  pullDentalEntries,
  removeInvoiceLine,
  updateInvoiceLine,
  voidInvoice,
} from '../services/invoiceService.js';
import { buildInvoicePdf } from '../services/documentService.js';
import { applyPayments, recordPayment, recordRefund } from '../services/paymentService.js';
import { addMovement, computeShiftSummary, getCurrentShift } from '../services/shiftService.js';
import { getVisitBillingStatus } from '../services/billingStatusService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const getServices = asyncHandler(async (req, res) => {
  const activeOnly = req.user.role === 'RECEPTIONIST' || req.user.role === 'DOCTOR';
  const data = await listServices({ activeOnly, category: req.query.category });
  res.json({ success: true, data });
});

export const postService = asyncHandler(async (req, res) => {
  const doc = await createService(req.body, req.user);
  res.status(201).json({ success: true, data: doc });
});

export const patchService = asyncHandler(async (req, res) => {
  const doc = await updateService(req.params.id, req.body, req.user);
  res.json({ success: true, data: doc });
});

export const putServiceDoctorPrices = asyncHandler(async (req, res) => {
  const doc = await setDoctorPrices(req.params.id, req.body.doctorPrices, req.user);
  res.json({ success: true, data: doc });
});

export const postInvoiceForVisit = asyncHandler(async (req, res) => {
  const { invoice, warnings } = await createInvoiceForVisit(req.params.visitId, req.user);
  res.status(201).json({ success: true, data: invoice, meta: { warnings } });
});

export const postManualInvoice = asyncHandler(async (req, res) => {
  const inv = await createManualInvoice(req.body.patientId, req.user);
  res.status(201).json({ success: true, data: inv });
});

export const getInvoices = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.patientId && mongoose.isValidObjectId(req.query.patientId)) filter.patient = req.query.patientId;
  if (req.query.visitId && mongoose.isValidObjectId(req.query.visitId)) filter.visit = req.query.visitId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.q) filter.number = { $regex: String(req.query.q).trim(), $options: 'i' };
  if (req.query.hasBalance === 'true' || req.query.hasBalance === '1') {
    filter.balance = { $gt: 0 };
  }
  if (req.query.overdueDays) {
    const days = Math.max(1, Number(req.query.overdueDays));
    filter.status = 'ISSUED';
    filter.balance = { $gt: 0 };
    filter.issuedAt = { $lt: new Date(Date.now() - days * 86400000) };
  }
  if (req.query.issuedFrom || req.query.issuedTo) {
    filter.issuedAt = filter.issuedAt || {};
    if (req.query.issuedFrom) filter.issuedAt.$gte = new Date(`${req.query.issuedFrom}T00:00:00Z`);
    if (req.query.issuedTo) filter.issuedAt.$lte = new Date(`${req.query.issuedTo}T23:59:59Z`);
  }

  const [items, total] = await Promise.all([
    Invoice.find(filter)
      .populate('patient', 'fullName serialNumber')
      .populate('createdBy', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  res.json({ success: true, data: items, meta: { page, limit, total } });
});

export const getInvoiceById = asyncHandler(async (req, res) => {
  const inv = await Invoice.findById(req.params.id)
    .populate('patient', 'fullName serialNumber')
    .populate('createdBy', 'name')
    .populate('issuedBy', 'name')
    .populate('lines.orderedBy', 'name')
    .populate('lines.performedBy', 'name')
    .lean();
  if (!inv) throw new ApiError(404, 'الفاتورة غير موجودة');

  const payments = await Payment.find({ invoice: inv._id })
    .populate('receivedBy', 'name')
    .sort({ createdAt: 1 })
    .lean();

  res.json({ success: true, data: { ...inv, payments } });
});

export const postInvoiceLine = asyncHandler(async (req, res) => {
  const inv = await addInvoiceLine(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data: inv });
});

export const patchInvoiceLine = asyncHandler(async (req, res) => {
  const inv = await updateInvoiceLine(req.params.id, req.params.lineId, req.body, req.user);
  res.json({ success: true, data: inv });
});

export const deleteInvoiceLine = asyncHandler(async (req, res) => {
  const inv = await removeInvoiceLine(req.params.id, req.params.lineId, req.user);
  res.json({ success: true, data: inv });
});

export const postPullDental = asyncHandler(async (req, res) => {
  const result = await pullDentalEntries(req.params.id, req.body?.visitId, req.user);
  res.json({
    success: true,
    data: result.invoice,
    meta: { addedCount: result.addedCount, skippedCount: result.skippedCount, warnings: result.warnings },
  });
});

export const putInvoiceDiscount = asyncHandler(async (req, res) => {
  const inv = await applyDiscount(req.params.id, req.body, req.user);
  res.json({ success: true, data: inv });
});

export const postIssueInvoice = asyncHandler(async (req, res) => {
  const inv = await issueInvoice(req.params.id, req.user);
  res.json({ success: true, data: inv });
});

export const postVoidInvoice = asyncHandler(async (req, res) => {
  const inv = await voidInvoice(req.params.id, req.body.reason, req.user);
  res.json({ success: true, data: inv });
});

export const postInvoicePayment = asyncHandler(async (req, res) => {
  const body = req.body;
  const result = body.payments
    ? await applyPayments(req.params.id, body.payments, req.user, { note: body.note })
    : await recordPayment(req.params.id, body, req.user);
  res.status(201).json({ success: true, data: result });
});

export const postInvoiceRefund = asyncHandler(async (req, res) => {
  const result = await recordRefund(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data: result });
});

export const getPaymentById = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id)
    .populate('patient', 'fullName serialNumber')
    .populate('invoice', 'number total paidTotal refundedTotal balance')
    .populate('receivedBy', 'name')
    .lean();
  if (!payment) throw new ApiError(404, 'الإيصال غير موجود');
  const cfg = await getBillingConfig();
  res.json({ success: true, data: { ...payment, receiptFooter: cfg.receiptFooter || '' } });
});

export const getMyCurrentShift = asyncHandler(async (req, res) => {
  const shift = await getCurrentShift(req.user);
  let payments = [];
  if (shift) {
    payments = await Payment.find({ shift: shift._id })
      .populate('patient', 'fullName serialNumber')
      .populate('invoice', 'number')
      .sort({ createdAt: -1 })
      .lean();
  }
  res.json({ success: true, data: shift ? { ...shift, payments } : null });
});

export const postShiftMovement = asyncHandler(async (req, res) => {
  const mov = await addMovement(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data: mov });
});

export const getShifts = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const [shifts, total] = await Promise.all([
    CashShift.find().populate('cashier', 'name role').sort({ openedAt: -1 }).skip(skip).limit(limit).lean(),
    CashShift.countDocuments(),
  ]);

  const enriched = await Promise.all(
    shifts.map(async (s) => ({
      ...s,
      summary: await computeShiftSummary(s),
    }))
  );

  res.json({ success: true, data: enriched, meta: { page, limit, total } });
});

export const getShiftById = asyncHandler(async (req, res) => {
  const shift = await CashShift.findById(req.params.id).populate('cashier', 'name role').lean();
  if (!shift) throw new ApiError(404, 'الوردية غير موجودة');
  const [summary, payments, movements] = await Promise.all([
    computeShiftSummary(shift),
    Payment.find({ shift: shift._id }).populate('patient', 'fullName serialNumber').populate('invoice', 'number').sort({ createdAt: -1 }).lean(),
    CashMovement.find({ shift: shift._id }).sort({ createdAt: -1 }).lean(),
  ]);
  res.json({ success: true, data: { ...shift, summary, payments, movements } });
});

export const getBillingVisitStatus = asyncHandler(async (req, res) => {
  const raw = String(req.query.ids || '');
  const ids = raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : [];
  const data = await getVisitBillingStatus(ids);
  res.json({ success: true, data });
});

// فاتورة PDF بأحدث بياناتها (تُولَّد عند الطلب)
export const getInvoicePdf = asyncHandler(async (req, res) => {
  const { buffer, invoice } = await buildInvoicePdf(req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(`${invoice.number || 'invoice'}.pdf`)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
});
