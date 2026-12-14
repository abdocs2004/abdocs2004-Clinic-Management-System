'use client';

import { useCallback, useEffect, useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api, requireRole } from '@/lib/api';

export default function AccountingShiftsPage() {
  const [shifts, setShifts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api('/shifts?limit=30');
      setShifts(Array.isArray(res) ? res : res?.data || []);
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (requireRole('ACCOUNTANT', 'ADMIN')) load();
  }, [load]);

  const openDetails = async (id) => {
    setMsg(null);
    const d = await api(`/shifts/${id}/details`);
    setSelected(d);
    setReviewNote('');
  };

  const handleReview = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api(`/shifts/${selected._id}/review`, {
        method: 'POST',
        body: JSON.stringify({ note: reviewNote.trim() || undefined }),
      });
      await openDetails(selected._id);
      await load();
      setMsg({ type: 'success', text: 'تم اعتماد الوردية' });
    } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 14 }}>أدراج الموظفين اليومية (لكل موظف في كل يوم)</h1>
      {msg && <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: 12 }}>{msg.text}</div>}

      <div className="card">
        {loading ? <p>جارٍ التحميل...</p> : (
          <table className="table">
            <thead>
              <tr><th>الموظف</th><th>الفتح</th><th>الحالة</th><th>الاعتماد</th><th>المتوقع</th><th>المعدود</th><th>الفرق</th><th>تفاصيل</th></tr>
            </thead>
            <tbody>
              {shifts.map((s) => (
                <tr key={s._id}>
                  <td>{s.employeeName || s.cashier?.name || '—'}</td>
                  <td>{new Date(s.openedAt).toLocaleString('ar-EG')}</td>
                  <td>{s.status === 'OPEN' ? 'مفتوحة' : 'مغلقة'}</td>
                  <td>{s.reviewStatus === 'APPROVED' ? 'معتمدة' : 'بانتظار'}</td>
                  <td>{s.status === 'CLOSED' ? s.expectedCash : s.summary?.expectedCash}</td>
                  <td>{s.countedCash ?? '—'}</td>
                  <td style={{ color: s.variance ? '#dc2626' : '#166534' }}>{s.variance ?? '—'}</td>
                  <td><button type="button" onClick={() => openDetails(s._id)} className="btn btn-outline" style={{ padding: '3px 10px', fontSize: 12 }}>عرض</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 640, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>وردية: {selected.employeeName || selected.cashier?.name}</h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <a href={`/print/shift?shift=${selected._id}`} target="_blank" rel="noreferrer" className="btn btn-outline" style={{ textDecoration: 'none', fontSize: 12 }}>طباعة التسليم ↗</a>
                <button type="button" onClick={() => setSelected(null)} className="btn btn-outline">إغلاق</button>
              </div>
            </div>

            <div style={{ background: '#f8fafc', padding: 10, borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
              <div>الرصيد الافتتاحي: <strong>{selected.summary?.openingFloat}</strong> • نقدي مدفوع: <strong>{selected.summary?.cashPayments}</strong> • مسترد نقدي: <strong>{selected.summary?.cashRefunds}</strong></div>
              <div>دخل: <strong>{selected.summary?.cashIn}</strong> • صرف: <strong>{selected.summary?.cashOut}</strong> • المتوقع: <strong>{selected.summary?.expectedCash}</strong></div>
              <div>محافظ إلكترونية: <strong>{selected.summary?.walletTotal}</strong> • إجمالي المحصّل: <strong>{selected.summary?.totalCollected}</strong></div>
            </div>

            {selected.status === 'CLOSED' && selected.reviewStatus === 'PENDING' && (
              <form onSubmit={handleReview} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <input type="text" className="input" style={{ flex: 1 }} placeholder="ملاحظة الاعتماد (إلزامية عند وجود فرق)" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
                <button type="submit" className="btn btn-primary">اعتماد الوردية</button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
