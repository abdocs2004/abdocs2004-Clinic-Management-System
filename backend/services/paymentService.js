import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import { computeShiftSummary, getOrCreateDailyDrawer } from './shiftService.js';
import { emitStaffEvent } from './realtimeHub.js';
import { fromCents, toCents } from '../utils/money.js';
import { nextNumber } from '../utils/serial.js';
import { audit } from '../utils/audit.js';
import { PAYMENT_METHODS, WALLET_PROVIDER_KEYS } from '../config/paymentMethods.js';
import { ApiError } from '../utils/apiError.js';
import { onInvoicePaid } from './medicalOrderService.js';

// تطبيع أجزاء الدفع: كل جزء إما نقدي أو محفظة إلكترونية (مع تحديد المحفظة).
export function normalizePaymentParts(parts) {
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new ApiError(400, 'يجب تحديد دفعة واحدة على الأقل');
  }
  if (parts.length > 4) {
    throw new ApiError(400, 'الحد الأقصى 4 دفعات في العملية الواحدة');
  }
  return parts.map((part) => {
    const method = part?.method;
    if (!PAYMENT_METHODS.includes(method)) {
      throw new ApiError(400, 'طريقة الدفع غير صالحة؛ المتاح: نقدي أو محفظة إلكترونية');
    }
    const cents = toCents(part.amount);
    if (!Number.isFinite(cents) || cents <= 0) {
      throw new ApiError(400, 'المبلغ يجب أن يكون أكبر من صفر');
    }
    let walletProvider;
    if (method === 'WALLET') {
      if (!WALLET_PROVIDER_KEYS.includes(part.walletProvider)) {
        throw new ApiError(400, 'اختر المحفظة الإلكترونية المستخدمة في الدفع');
      }
      walletProvider = part.walletProvider;
    }
    const reference = part.reference ? String(part.reference).trim().slice(0, 60) : undefined;
    return { method, walletProvider, cents, amount: fromCents(cents), reference: reference || undefined };
  });
}

export function sumPartsCents(parts) {
  return parts.reduce((s, p) => s + p.cents, 0);
}

// تسجيل دفعة واحدة أو أكثر (دفع مقسّم من مصدرين) على فاتورة صادرة بعملية واحدة.
// requireFull: يجب أن يساوي مجموع الدفعات الرصيد المتبقي بالكامل.
export async function applyPayments(invoiceId, rawParts, user, { requireFull = false, note } = {}) {
  const shift = await getOrCreateDailyDrawer(user);

  const parts = normalizePaymentParts(rawParts);
  const totalCents = sumPartsCents(parts);
  const total = fromCents(totalCents);

  const preInv = await Invoice.findById(invoiceId).lean();
  if (!preInv) throw new ApiError(404, 'الفاتورة غير موجودة');
  if (preInv.status !== 'ISSUED') {
    throw new ApiError(409, 'يمكن الدفع على الفواتير الصادرة فقط');
  }
  const preBalanceCents = toCents(preInv.total) - toCents(preInv.paidTotal || 0) + toCents(preInv.refundedTotal || 0);
  if (totalCents > preBalanceCents) {
    throw new ApiError(400, 'المبلغ المدفوع يتجاوز الرصيد المتبقي على الفاتورة');
  }
  if (requireFull && totalCents !== preBalanceCents) {
    throw new ApiError(400, `يجب أن يساوي مجموع الدفعات المبلغ المطلوب (${fromCents(preBalanceCents)})`);
  }

  // Atomic update ensuring paidTotal + total <= invoice total + refundedTotal
  const updatedInv = await Invoice.findOneAndUpdate(
    {
      _id: invoiceId,
      status: 'ISSUED',
      $expr: {
        $lte: [
          { $round: [{ $add: ['$paidTotal', total] }, 2] },
          { $round: [{ $add: ['$total', '$refundedTotal'] }, 2] },
        ],
      },
    },
    [
      { $set: { paidTotal: { $round: [{ $add: ['$paidTotal', total] }, 2] } } },
      {
        $set: {
          balance: {
            $round: [{ $subtract: [{ $add: ['$total', '$refundedTotal'] }, '$paidTotal'] }, 2],
          },
        },
      },
      { $set: { status: { $cond: [{ $lte: ['$balance', 0] }, 'PAID', 'ISSUED'] } } },
    ],
    { new: true }
  );

  if (!updatedInv) {
    throw new ApiError(409, 'تجاوز المبلغ الرصيد المتاح أو تغيرت حالة الفاتورة؛ أعد المحاولة');
  }

  const created = [];
  try {
    for (const part of parts) {
      const number = await nextNumber('payment');
      const payment = await Payment.create({
        number,
        invoice: updatedInv._id,
        patient: updatedInv.patient,
        type: 'PAYMENT',
        method: part.method,
        walletProvider: part.walletProvider,
        amount: part.amount,
        reference: part.reference,
        receivedBy: user._id,
        shift: shift._id,
        note: note || undefined,
      });
      created.push(payment);
    }
  } catch (err) {
    // Compensate: remove partially created payments and reverse the invoice update
    if (created.length) await Payment.deleteMany({ _id: { $in: created.map((c) => c._id) } }).catch(() => {});
    await Invoice.findByIdAndUpdate(invoiceId, [
      { $set: { paidTotal: { $round: [{ $subtract: ['$paidTotal', total] }, 2] } } },
      { $set: { balance: { $round: [{ $subtract: [{ $add: ['$total', '$refundedTotal'] }, '$paidTotal'] }, 2] }, status: 'ISSUED' } },
    ]).catch(() => {});
    throw err;
  }

  for (const payment of created) {
    await audit(user, 'PAYMENT_RECEIVED', 'Payment', payment._id, {
      invoiceId: String(updatedInv._id),
      amount: payment.amount,
      method: payment.method,
      walletProvider: payment.walletProvider || null,
    });
  }
  emitStaffEvent({
    type: 'billing.changed',
    visitId: updatedInv.visit ? String(updatedInv.visit) : undefined,
    invoiceId: String(updatedInv._id),
  });

  // سداد كامل لفاتورة أمر خدمات طبية → تظهر الخدمات المدفوعة في المعمل/الأشعة
  if (updatedInv.status === 'PAID') {
    await onInvoicePaid(updatedInv._id).catch((e) => console.error('onInvoicePaid failed (will reconcile):', e.message));
  }

  return { payments: created, payment: created[0], invoice: updatedInv };
}

export async function recordPayment(invoiceId, { amount, method, walletProvider, reference, note }, user) {
  return applyPayments(invoiceId, [{ amount, method, walletProvider, reference }], user, { note });
}

export async function recordRefund(invoiceId, { amount, method, walletProvider, reason, note }, user) {
  const shift = await getOrCreateDailyDrawer(user);

  const amtCents = toCents(amount);
  if (amtCents <= 0) throw new ApiError(400, 'المبلغ يجب أن يكون أكبر من صفر');
  const amt = fromCents(amtCents);
  const [refundPart] = normalizePaymentParts([{ amount, method, walletProvider }]);

  const inv = await Invoice.findById(invoiceId);
  if (!inv) throw new ApiError(404, 'الفاتورة غير موجودة');
  if (inv.status !== 'ISSUED' && inv.status !== 'PAID') {
    throw new ApiError(409, 'لا يمكن الاسترداد من فاتورة غير صادرة');
  }

  const netPaidCents = toCents(inv.paidTotal || 0) - toCents(inv.refundedTotal || 0);
  if (amtCents > netPaidCents) {
    throw new ApiError(400, 'مبلغ الاسترداد يتجاوز صافي المبلغ المدفوع');
  }

  if (refundPart.method === 'CASH') {
    const summary = await computeShiftSummary(shift);
    if (toCents(summary.expectedCash) - amtCents < 0) {
      throw new ApiError(400, 'لا يمكن أن يصبح النقد المتوقع في الوردية سالبًا بعد الاسترداد');
    }
  }

  const number = await nextNumber('payment');
  const refund = await Payment.create({
    number,
    invoice: inv._id,
    patient: inv.patient,
    type: 'REFUND',
    method: refundPart.method,
    walletProvider: refundPart.walletProvider,
    amount: amt,
    reason,
    receivedBy: user._id,
    shift: shift._id,
    note: note || undefined,
  });

  inv.refundedTotal = fromCents(toCents(inv.refundedTotal || 0) + amtCents);
  inv.balance = fromCents(toCents(inv.total) - toCents(inv.paidTotal) + toCents(inv.refundedTotal));
  if (toCents(inv.balance) > 0 && inv.status === 'PAID') {
    inv.status = 'ISSUED';
  }
  await inv.save();

  await audit(user, 'REFUND_ISSUED', 'Payment', refund._id, {
    invoiceId: String(inv._id),
    amount: amt,
    method: refundPart.method,
    walletProvider: refundPart.walletProvider || null,
  });
  emitStaffEvent({
    type: 'billing.changed',
    visitId: inv.visit ? String(inv.visit) : undefined,
    invoiceId: String(inv._id),
  });

  return { refund, invoice: inv };
}
