import { asyncHandler } from '../utils/asyncHandler.js';
import { listPayments } from '../services/paymentListService.js';
import { WALLET_PROVIDERS } from '../config/paymentMethods.js';

export const getPayments = asyncHandler(async (req, res) => {
  const result = await listPayments(req.user, req.query);
  res.json({ success: true, data: result.items, meta: { ...result.meta, totals: result.totals, shift: result.shift } });
});

export const getWalletProviders = asyncHandler(async (req, res) => {
  res.json({ success: true, data: WALLET_PROVIDERS });
});
