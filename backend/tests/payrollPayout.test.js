import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computePayoutStatus, payrollReportToCsv } from '../services/payrollPayoutService.js';

describe('payrollPayoutService', () => {
  it('computes UNPAID, PARTIAL, and PAID payout statuses accurately', () => {
    assert.equal(computePayoutStatus(10000, 0), 'UNPAID');
    assert.equal(computePayoutStatus(10000, 4000), 'PARTIAL');
    assert.equal(computePayoutStatus(10000, 10000), 'PAID');
  });

  it('exports payroll report to CSV with UTF-8 BOM and formula protection', () => {
    const csv = payrollReportToCsv({
      statements: [
        {
          month: '2026-12',
          revision: 1,
          doctor: { name: '=Dr. Test' },
          summary: { baseSalaryCents: 100000, grossCommissionCents: 20000, netPayCents: 120000 },
          paidCents: 50000,
          payoutStatus: 'PARTIAL',
        },
      ],
    });
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes("'=Dr. Test"));
    assert.ok(csv.includes('PARTIAL'));
  });
});
