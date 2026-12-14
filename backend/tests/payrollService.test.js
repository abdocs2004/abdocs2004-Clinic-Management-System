import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateDoctorPayroll } from '../services/payrollService.js';

const DOC_1 = '650000000000000000000001';
const DOC_2 = '650000000000000000000002';

const visitMap = new Map([
  ['v1', DOC_1],
  ['v2', DOC_1],
  ['v3', DOC_2],
]);

describe('payrollService.calculateDoctorPayroll (راتب أساسي + نسبة ربح)', () => {
  it('يحسب الراتب الأساسي + نسبة من صافي فواتير مرضاه فقط', () => {
    const profile = { baseSalaryCents: 10000, profitPercentBp: 1000, };
    const invoices = [
      { _id: 'i1', number: 'INV-1', status: 'PAID', visit: 'v1', lines: [{ net: 400 }, { net: 100 }] },
      { _id: 'i2', number: 'INV-2', status: 'ISSUED', visit: 'v2', lines: [{ net: 500 }] },
      { _id: 'i3', number: 'INV-3', status: 'PAID', visit: 'v3', lines: [{ net: 900 }] }, // دكتور آخر
      { _id: 'i4', number: 'INV-4', status: 'VOID', visit: 'v1', lines: [{ net: 700 }] },
      { _id: 'i5', number: 'INV-5', status: 'DRAFT', visit: 'v1', lines: [{ net: 700 }] },
    ];
    const res = calculateDoctorPayroll({ doctorId: DOC_1, profile, invoices, visitDoctorMap: visitMap });
    // يُحتسب المسدَّد فقط: i1 = 500 صافي * 10% = 50.00 => 5000 سنت (i2 صادرة غير مسددة)
    assert.equal(res.summary.totalRevenueCents, 50000);
    assert.equal(res.summary.grossCommissionCents, 5000);
    assert.equal(res.summary.netPayCents, 15000);
    assert.equal(res.summary.visitCount, 1);
  });

  it('مثال: 20 ألف دخلت من المرضى ونسبة 10% = 2000 + الراتب 100', () => {
    const profile = { baseSalaryCents: 10000, profitPercentBp: 1000, };
    const invoices = [{ _id: 'i1', status: 'PAID', visit: 'v1', lines: [{ net: 20000 }] }];
    const res = calculateDoctorPayroll({ doctorId: DOC_1, profile, invoices, visitDoctorMap: visitMap });
    assert.equal(res.summary.grossCommissionCents, 200000);
    assert.equal(res.summary.netPayCents, 210000);
  });

  it('النسبة تُحتسب عند السداد فقط (الفواتير غير المسددة مستبعدة)', () => {
    const profile = { baseSalaryCents: 0, profitPercentBp: 2000, };
    const invoices = [
      { _id: 'i1', status: 'ISSUED', visit: 'v1', lines: [{ net: 1000 }] },
      { _id: 'i2', status: 'PAID', visit: 'v1', lines: [{ net: 500 }] },
    ];
    const res = calculateDoctorPayroll({ doctorId: DOC_1, profile, invoices, visitDoctorMap: visitMap });
    assert.equal(res.summary.grossCommissionCents, 10000);
  });

  it('يخصم نسبة الدكتور من المستردات (ولا يوجد خصم مستلزمات)', () => {
    const profile = { baseSalaryCents: 0, profitPercentBp: 1000, supplyDeduction: { type: 'PERCENT_OF_REVENUE', value: 2 } };
    const inv = { _id: 'i1', number: 'INV-1', status: 'PAID', visit: 'v1', lines: [{ net: 1000 }] };
    const refunds = [{ amount: 200, invoice: inv }, { amount: 50, invoice: { _id: 'x', status: 'PAID', visit: 'v3', lines: [] } }];
    const res = calculateDoctorPayroll({ doctorId: DOC_1, profile, invoices: [inv], refunds, visitDoctorMap: visitMap });
    assert.equal(res.summary.grossCommissionCents, 10000); // 100.00
    assert.equal(res.summary.refundClawbackCents, -2000); // 10% من 200
    assert.equal(res.summary.supplyDeductionCents, 0); // أُلغي خصم المستلزمات
    assert.equal(res.summary.netPayCents, 8000);
  });

  it('بدون نسبة ربح يبقى الراتب الأساسي فقط', () => {
    const res = calculateDoctorPayroll({
      doctorId: DOC_1,
      profile: { baseSalaryCents: 5000, profitPercentBp: 0 },
      invoices: [{ _id: 'i1', status: 'PAID', visit: 'v1', lines: [{ net: 1000 }] }],
      visitDoctorMap: visitMap,
    });
    assert.equal(res.summary.netPayCents, 5000);
  });

  it('النسبة تشمل التحاليل والأشعة التي طلبها الدكتور، مع تفصيل حسب النوع', () => {
    const profile = { baseSalaryCents: 0, profitPercentBp: 1000 };
    const invoices = [
      { _id: 'c', number: 'C', status: 'PAID', visit: 'v1', lines: [{ category: 'CONSULTATION', net: 1000 }] },
      { _id: 'l', number: 'L', status: 'PAID', visit: 'v1', lines: [{ category: 'LAB', net: 300 }, { category: 'LAB', net: 200 }, { category: 'RADIOLOGY', net: 500 }] },
      { _id: 'u', number: 'U', status: 'ISSUED', visit: 'v1', lines: [{ category: 'LAB', net: 999 }] }, // غير مسددة
    ];
    const res = calculateDoctorPayroll({ doctorId: DOC_1, profile, invoices, visitDoctorMap: visitMap });
    const cat = Object.fromEntries(res.byCategory.map((c) => [c.category, c.amountCents]));
    assert.equal(cat.CONSULTATION, 10000);
    assert.equal(cat.LAB, 5000);
    assert.equal(cat.RADIOLOGY, 5000);
    assert.equal(res.summary.grossCommissionCents, 20000);
  });

  it('المريض الخارجي (زيارة بلا دكتور) لا يدخل في نسبة أي دكتور', () => {
    const profile = { baseSalaryCents: 0, profitPercentBp: 1000 };
    const invoices = [{ _id: 'w', status: 'PAID', visit: 'walkin', lines: [{ category: 'LAB', net: 400 }] }];
    const res = calculateDoctorPayroll({ doctorId: DOC_1, profile, invoices, visitDoctorMap: new Map([['walkin', 'undefined']]) });
    assert.equal(res.summary.grossCommissionCents, 0);
  });
});
