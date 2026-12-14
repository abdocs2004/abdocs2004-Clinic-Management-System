import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone } from '../utils/phone.js';

describe('normalizePhone', () => {
  it('normalizes all Egyptian local/international/Arabic-Indic formats to +201012345678', () => {
    const inputs = [
      '01012345678',
      '010 1234 5678',
      '+201012345678',
      '00201012345678',
      '٠١٠١٢٣٤٥٦٧٨',
      '(010) 1234-5678'
    ];
    for (const raw of inputs) {
      assert.equal(normalizePhone(raw, '20'), '+201012345678', `Failed for input: ${raw}`);
    }
  });

  it('returns null when fewer than 7 digits', () => {
    assert.equal(normalizePhone('123456', '20'), null);
    assert.equal(normalizePhone('010-12', '20'), null);
    assert.equal(normalizePhone('', '20'), null);
    assert.equal(normalizePhone(null, '20'), null);
  });

  it('preserves international numbers starting with + after cleaning', () => {
    assert.equal(normalizePhone('+1 (415) 555-2671', '20'), '+14155552671');
    assert.equal(normalizePhone('00966 50 123 4567', '20'), '+966501234567');
  });
});
