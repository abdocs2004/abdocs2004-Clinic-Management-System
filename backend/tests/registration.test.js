import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Service from '../models/Service.js';
import { resolveConsultationPrice } from '../services/serviceCatalogService.js';
import { evaluateFollowUp, computeVisitFee, calendarDaysBetween } from '../services/visitPricingService.js';
import { normalizePaymentParts, sumPartsCents } from '../services/paymentService.js';
import { recalculateTotals } from '../services/invoiceService.js';

describe('قواعد إعادة الكشف', () => {
  const now = new Date('2026-12-20T09:00:00Z');
  it('إعادة الكشف مجانية داخل المدة (10 أيام) من تاريخ الكشف', () => {
    const r = evaluateFollowUp({ lastConsultationDate: new Date('2026-12-12T08:00:00Z'), windowDays: 10, now });
    assert.equal(r.eligible, true);
    assert.equal(r.daysLeft, 2);
  });
  it('اليوم العاشر ما زال ضمن المدة', () => {
    const r = evaluateFollowUp({ lastConsultationDate: new Date('2026-12-10T08:00:00Z'), windowDays: 10, now });
    assert.equal(r.eligible, true);
    assert.equal(r.daysLeft, 0);
  });
  it('بعد المدة يدفع كشفًا جديدًا', () => {
    const r = evaluateFollowUp({ lastConsultationDate: new Date('2026-12-09T08:00:00Z'), windowDays: 10, now });
    assert.equal(r.eligible, false);
    assert.equal(r.reason, 'WINDOW_EXPIRED');
  });
  it('بدون كشف سابق أو بدون قاعدة لا توجد إعادة كشف', () => {
    assert.equal(evaluateFollowUp({ lastConsultationDate: null, windowDays: 10, now }).reason, 'NO_PREVIOUS_CONSULTATION');
    assert.equal(evaluateFollowUp({ lastConsultationDate: new Date('2026-12-19T08:00:00Z'), windowDays: 0, now }).reason, 'NO_RULE');
  });
  it('حساب الأيام التقويمية', () => {
    assert.equal(calendarDaysBetween(new Date('2026-12-10T10:00:00Z'), new Date('2026-12-11T09:00:00Z')), 1);
  });
});

describe('رسوم الزيارة وخصم التوصية', () => {
  it('خصم المريض الدائم يسري على الكشف وإعادة الكشف', () => {
    const c = computeVisitFee({ price: 5000, referralPercent: 20 });
    assert.equal(c.discount, 1000);
    assert.equal(c.net, 4000);
    const f = computeVisitFee({ price: 3000, referralPercent: 20 });
    assert.equal(f.discount, 600);
    assert.equal(f.net, 2400);
  });
  it('بدون خصم لا يتغير السعر', () => {
    assert.equal(computeVisitFee({ price: 3000 }).net, 3000);
  });
  it('إعادة كشف مجانية = صفر', () => {
    assert.equal(computeVisitFee({ price: 0 }).netCents, 0);
  });
});

describe('الدفع المقسم (نقدي + محافظ)', () => {
  it('يقبل نقدي ومحفظة يمنية ويجمع المبالغ', () => {
    const parts = normalizePaymentParts([
      { method: 'CASH', amount: 2000 },
      { method: 'WALLET', walletProvider: 'FLOOSAK', amount: 1500.5, reference: 'T1' },
    ]);
    assert.equal(sumPartsCents(parts), 350050);
    assert.equal(parts[1].walletProvider, 'FLOOSAK');
  });
  it('يرفض المحفظة بدون تحديدها أو طرق الدفع المحذوفة', () => {
    assert.throws(() => normalizePaymentParts([{ method: 'WALLET', amount: 10 }]), /المحفظة/);
    assert.throws(() => normalizePaymentParts([{ method: 'CARD', amount: 10 }]), /طريقة الدفع/);
    assert.throws(() => normalizePaymentParts([{ method: 'CASH', amount: 0 }]), /أكبر من صفر/);
    assert.throws(() => normalizePaymentParts([]), /دفعة واحدة/);
  });
});

describe('مجاميع الفاتورة مع خصم المريض الدائم', () => {
  const mk = (extra = {}) => ({
    lines: [
      { category: 'CONSULTATION', quantity: 1, unitPrice: 5000 },
      { category: 'LAB', quantity: 1, unitPrice: 1000 },
    ],
    paidTotal: 0, refundedTotal: 0, ...extra,
  });
  it('خصم المريض الدائم يسري على كل البنود (كشف وتحاليل وأشعة)', () => {
    const inv = recalculateTotals(mk({ patientDiscount: { percent: 10, source: 'ADMIN' } }));
    assert.equal(inv.referralDiscountTotal, 600);
    assert.equal(inv.discountTotal, 600);
    assert.equal(inv.lines[0].net, 4500);
    assert.equal(inv.lines[1].net, 900);
    assert.equal(inv.total, 5400);
  });
  it('فواتير قديمة بحقل referral تُحسب بنفس القاعدة', () => {
    assert.equal(recalculateTotals(mk({ referral: { percent: 10 } })).total, 5400);
  });
  it('الخصم الإضافي يُحسب بعد خصم المريض', () => {
    const inv = recalculateTotals(mk({ patientDiscount: { percent: 10 }, discount: { type: 'PERCENT', value: 10 } }));
    // بعد خصم المريض: 5400 -> خصم 10% = 540
    assert.equal(inv.discountTotal, 1140);
    assert.equal(inv.total, 4860);
  });
  it('بدون توصية لا يتغير الحساب القديم', () => {
    const inv = recalculateTotals(mk({ discount: { type: 'AMOUNT', value: 600 } }));
    assert.equal(inv.referralDiscountTotal, 0);
    assert.equal(inv.total, 5400);
  });
});

describe('مصدر السعر في resolveConsultationPrice', () => {
  it('طبيب سعره الخاص 0 مع defaultPrice=3000 يعيد 0 و DOCTOR، وطبيب بدون سعر خاص يعيد 3000 و DEFAULT', async () => {
    const origFind = Service.find;
    Service.find = () => ({
      sort: () => ({
        lean: async () => [{
          _id: 'svc1',
          defaultPrice: 3000,
          doctorPrices: [{ doctor: 'doc-free', price: 0 }],
        }],
      }),
    });
    try {
      const freeDoc = await resolveConsultationPrice('doc-free', null, 'CONSULTATION');
      assert.equal(freeDoc.price, 0);
      assert.equal(freeDoc.priceSource, 'DOCTOR');

      const otherDoc = await resolveConsultationPrice('doc-other', null, 'CONSULTATION');
      assert.equal(otherDoc.price, 3000);
      assert.equal(otherDoc.priceSource, 'DEFAULT');
    } finally {
      Service.find = origFind;
    }
  });
});
