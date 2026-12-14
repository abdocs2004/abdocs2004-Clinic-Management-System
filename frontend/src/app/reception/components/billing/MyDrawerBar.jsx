'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** درج الموظف اليومي: يُنشأ تلقائيًا ولا يحتاج فتحًا أو إغلاقًا؛ كل عمليات الموظف تُنسب لحسابه. */
export default function MyDrawerBar() {
  const [shift, setShift] = useState(null);
  const [movModal, setMovModal] = useState(false);
  const [movType, setMovType] = useState('CASH_OUT');
  const [movAmount, setMovAmount] = useState('');
  const [movReason, setMovReason] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setShift((await api('/shifts/current')) || null); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const handleMovement = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/shifts/${shift._id}/movements`, {
        method: 'POST',
        body: JSON.stringify({ type: movType, amount: Number(movAmount), reason: movReason.trim() }),
      });
      setMovModal(false); setMovAmount(''); setMovReason('');
      await load();
    } catch (err) { setError(err.message); }
  };

  if (!shift) return null;
  const sum = shift.summary || {};

  return (
    <div className="card" style={{ marginBottom: 16, padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, background: '#f0fdf4', border: '1px solid #86efac' }}>
      <div style={{ fontSize: 13 }}>
        <strong>{shift.employeeName || shift.cashier?.name}</strong> — درج اليوم • المحصّل: <strong>{sum.totalCollected ?? 0}</strong> • النقد: <strong>{sum.expectedCash ?? 0}</strong> • محافظ: <strong>{sum.walletTotal ?? 0}</strong>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Link href="/reception/my-profile" className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12, textDecoration: 'none' }}>ملفي وإجمالي تعاملاتي</Link>
        <button type="button" onClick={() => { setError(''); setMovModal(true); }} className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12 }}>حركة نقدية</button>
      </div>
      {movModal && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 400, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>حركة نقدية</h3>
            {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}
            <form onSubmit={handleMovement} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select className="input" value={movType} onChange={(e) => setMovType(e.target.value)}>
                <option value="CASH_OUT">صرف من الدرج (CASH_OUT)</option>
                <option value="CASH_IN">إيداع بالدرج (CASH_IN)</option>
              </select>
              <input type="number" className="input" min={0.01} step="0.01" required placeholder="المبلغ" value={movAmount} onChange={(e) => setMovAmount(e.target.value)} />
              <input type="text" className="input" minLength={3} maxLength={200} required placeholder="السبب (3 أحرف على الأقل)" value={movReason} onChange={(e) => setMovReason(e.target.value)} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" onClick={() => setMovModal(false)} className="btn btn-outline">إلغاء</button>
                <button type="submit" className="btn btn-primary">حفظ</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
