import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import { fromCents, toCents } from '../utils/money.js';

export async function getVisitBillingStatus(visitIds = []) {
  const validIds = visitIds
    .filter((id) => mongoose.isValidObjectId(id))
    .slice(0, 100)
    .map((id) => new mongoose.Types.ObjectId(id));

  const result = {};
  for (const id of validIds) {
    result[String(id)] = {
      invoiced: false,
      invoiceCount: 0,
      total: 0,
      paid: 0,
      balance: 0,
      state: 'NONE',
    };
  }
  if (validIds.length === 0) return result;

  const invoices = await Invoice.find({
    visit: { $in: validIds },
    status: { $ne: 'VOID' },
  })
    .select('visit status total paidTotal refundedTotal balance')
    .lean();

  const grouped = new Map();
  for (const inv of invoices) {
    const vid = String(inv.visit);
    if (!grouped.has(vid)) grouped.set(vid, []);
    grouped.get(vid).push(inv);
  }

  for (const [vid, list] of grouped.entries()) {
    let totalCents = 0;
    let paidCents = 0;
    let balanceCents = 0;
    for (const inv of list) {
      totalCents += toCents(inv.total || 0);
      paidCents += toCents(inv.paidTotal || 0) - toCents(inv.refundedTotal || 0);
      balanceCents += toCents(inv.balance || 0);
    }

    let state = 'UNPAID';
    if (balanceCents <= 0 && list.some((i) => i.status === 'PAID' || i.status === 'ISSUED')) {
      state = 'PAID';
    } else if (paidCents > 0) {
      state = 'PARTIAL';
    }

    result[vid] = {
      invoiced: true,
      invoiceCount: list.length,
      total: fromCents(totalCents),
      paid: fromCents(paidCents),
      balance: fromCents(balanceCents),
      state,
    };
  }

  return result;
}
