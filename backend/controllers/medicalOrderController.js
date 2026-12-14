import {
  getDraft, saveDraft, listPendingPayment, issueOrderInvoice, cancelOrderItem, ordersForVisit,
} from '../services/medicalOrderService.js';
import { DEPARTMENTS } from '../config/medicalOrders.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const getVisitOrders = asyncHandler(async (req, res) => {
  const [orders, draft] = await Promise.all([ordersForVisit(req.params.visitId, req.user), getDraft(req.params.visitId, req.user)]);
  res.json({ success: true, data: { draft, orders } });
});

export const putDraft = asyncHandler(async (req, res) => {
  const draft = await saveDraft(req.params.visitId, req.user, req.body);
  res.json({ success: true, data: draft });
});

export const getPending = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await listPendingPayment() });
});

export const postInvoice = asyncHandler(async (req, res) => {
  const invoice = await issueOrderInvoice(req.params.id, req.user);
  res.json({ success: true, data: invoice });
});

export const postCancelItem = asyncHandler(async (req, res) => {
  const { department } = req.params;
  if (!DEPARTMENTS.includes(department)) throw new ApiError(400, 'القسم غير صالح');
  const item = await cancelOrderItem(department, req.params.itemId, req.body.reason, req.user);
  res.json({ success: true, data: item });
});
