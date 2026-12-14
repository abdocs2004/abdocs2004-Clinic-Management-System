import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { applyAdjustmentsToSummary, escapeCsvCell } from '../services/payrollPeriodService.js';

describe('payrollPeriodService', () => {
  it('applies BONUS, ADVANCE, and PENALTY adjustments accurately in cents', () => {
    const base = { netPayCents: 100000 }; // 1000.00
    const adjustments = [
      { type: 'BONUS', amountCents: 25000 }, // +250
      { type: 'ADVANCE', amountCents: 10000 }, // -100
      { type: 'PENALTY', amountCents: 5000 }, // -50
    ];
    const res = applyAdjustmentsToSummary(base, adjustments);
    assert.equal(res.bonusCents, 25000);
    assert.equal(res.adjustmentDeductionCents, -15000);
    assert.equal(res.netPayCents, 110000);
    assert.equal(res.netPay, 1100);
  });

  it('protects CSV cells against formula injection', () => {
    assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
    assert.equal(escapeCsvCell('+1+1'), "'+1+1");
    assert.equal(escapeCsvCell('-100'), "'-100");
    assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCsvCell('عادي'), 'عادي');
  });
});
