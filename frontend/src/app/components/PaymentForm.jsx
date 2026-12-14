'use client';
import { WALLET_PROVIDERS, money } from '../../lib/payments';

export const emptyPart = (amount = '') => ({ method: 'CASH', walletProvider: '', amount: String(amount), reference: '' });

const toCents = (v) => Math.round((Number(v) || 0) * 100);

/** Returns an Arabic error message, or '' when the split fully covers `total`. */
export function validateParts(parts, total) {
  if (!parts.length) return 'أضف طريقة دفع واحدة على الأقل';
  for (const p of parts) {
    if (!(Number(p.amount) > 0)) return 'أدخل مبلغًا صحيحًا لكل طريقة دفع';
    if (p.method === 'WALLET' && !p.walletProvider) return 'اختر المحفظة الإلكترونية';
  }
  const paid = parts.reduce((s, p) => s + toCents(p.amount), 0);
  if (paid !== toCents(total)) {
    return paid < toCents(total)
      ? `المبلغ المدفوع أقل من المطلوب بمقدار ${money((toCents(total) - paid) / 100)}`
      : `المبلغ المدفوع أكبر من المطلوب بمقدار ${money((paid - toCents(total)) / 100)}`;
  }
  return '';
}

export function toPayload(parts) {
  return parts.map((p) => ({
    method: p.method,
    ...(p.method === 'WALLET' ? { walletProvider: p.walletProvider } : {}),
    amount: Number(p.amount),
    ...(p.reference ? { reference: p.reference.trim() } : {})
  }));
}

/**
 * Split payment editor: cash and/or e-wallet, up to 2 sources by default.
 * The total must be paid in full (validated by the caller with validateParts).
 */
export default function PaymentForm({ total, parts, onChange, maxParts = 2 }) {
  const paid = parts.reduce((s, p) => s + toCents(p.amount), 0);
  const remaining = (toCents(total) - paid) / 100;

  const update = (i, patch) => onChange(parts.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  const addPart = () => onChange([...parts, emptyPart(remaining > 0 ? remaining : '')]);
  const removePart = (i) => {
    const next = parts.filter((_, idx) => idx !== i);
    if (next.length === 1) next[0] = { ...next[0], amount: String(total) };
    onChange(next);
  };
  const setMethod = (i, method) => update(i, { method, walletProvider: method === 'CASH' ? '' : parts[i].walletProvider });
  const setAmount = (i, amount) => {
    const next = parts.map((p, idx) => (idx === i ? { ...p, amount } : p));
    if (next.length === 2) {
      const other = 1 - i;
      const rest = Math.max(0, (toCents(total) - toCents(amount)) / 100);
      next[other] = { ...next[other], amount: String(rest) };
    }
    onChange(next);
  };

  return (
    <div className="payment-form">
      {parts.map((p, i) => (
        <div key={i} className="payment-part">
          <div className="payment-part-fields">
            <div className="form-group">
              <label>طريقة الدفع</label>
              <select value={p.method} onChange={(e) => setMethod(i, e.target.value)}>
                <option value="CASH">نقدي</option>
                <option value="WALLET">محفظة إلكترونية</option>
              </select>
            </div>
            {p.method === 'WALLET' && (
              <div className="form-group">
                <label>المحفظة</label>
                <select value={p.walletProvider} onChange={(e) => update(i, { walletProvider: e.target.value })}>
                  <option value="">— اختر المحفظة —</option>
                  {WALLET_PROVIDERS.map((w) => <option key={w.key} value={w.key}>{w.label}</option>)}
                </select>
              </div>
            )}
            <div className="form-group">
              <label>المبلغ</label>
              <input type="number" min="0" step="any" inputMode="decimal" value={p.amount} onChange={(e) => setAmount(i, e.target.value)} />
            </div>
            {p.method === 'WALLET' && (
              <div className="form-group">
                <label>رقم العملية (اختياري)</label>
                <input type="text" maxLength={60} value={p.reference || ''} onChange={(e) => update(i, { reference: e.target.value })} />
              </div>
            )}
          </div>
          {parts.length > 1 && (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => removePart(i)}>حذف</button>
          )}
        </div>
      ))}
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        {parts.length < maxParts && (
          <button type="button" className="btn btn-outline btn-sm" onClick={addPart}>+ تقسيم الدفع على مصدر آخر</button>
        )}
        <span className={remaining === 0 ? 'badge badge-ok' : 'badge badge-urgent'}>
          {remaining === 0 ? 'تم تغطية المبلغ كاملًا' : remaining > 0 ? `المتبقي ${money(remaining)}` : `زيادة ${money(-remaining)}`}
        </span>
      </div>
    </div>
  );
}
