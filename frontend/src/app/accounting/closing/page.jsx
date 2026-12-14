'use client';

import { useCallback, useEffect, useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api, getUser, requireRole } from '@/lib/api';

export default function AccountingClosingPage() {
  const [days, setDays] = useState([]);
  const [selectedDay, setSelectedDay] = useState('');
  const [preview, setPreview] = useState(null);
  const [note, setNote] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [msg, setMsg] = useState(null);
  const user = getUser();

  const loadDays = useCallback(async () => {
    try {
      const res = await api('/closing/days');
      setDays(Array.isArray(res) ? res : []);
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  }, []);

  useEffect(() => {
    if (requireRole('ACCOUNTANT', 'ADMIN')) loadDays();
  }, [loadDays]);

  const openPreview = async (dk) => {
    setSelectedDay(dk);
    setMsg(null);
    try {
      const p = await api(`/closing/${dk}/preview`);
      setPreview(p);
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const handleClose = async () => {
    setMsg(null);
    try {
      await api(`/closing/${selectedDay}/close`, { method: 'POST', body: JSON.stringify({ note: note.trim() || undefined }) });
      setMsg({ type: 'success', text: `تم إقفال يوم ${selectedDay}` });
      setNote('');
      await loadDays();
      await openPreview(selectedDay);
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const handleReopen = async () => {
    setMsg(null);
    try {
      await api(`/closing/${selectedDay}/reopen`, { method: 'POST', body: JSON.stringify({ reason: reopenReason.trim() }) });
      setMsg({ type: 'success', text: `تمت إعادة فتح يوم ${selectedDay}` });
      setReopenReason('');
      await loadDays();
      await openPreview(selectedDay);
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 14 }}>الإقفال اليومي الواحد</h1>
      {msg && <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: 12 }}>{msg.text}</div>}

      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 16, alignItems: 'start' }}>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>الأيام</h3>
          <table className="table" style={{ fontSize: 13 }}>
            <thead><tr><th>اليوم</th><th>الحالة</th><th>إجراء</th></tr></thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.dayKey}>
                  <td>{d.dayKey}</td>
                  <td>{d.status === 'CLOSED' ? 'مقفل' : d.status === 'REOPENED' ? 'أعيد فتحه' : 'غير مقفل'}</td>
                  <td><button type="button" onClick={() => openPreview(d.dayKey)} className="btn btn-outline" style={{ padding: '3px 8px', fontSize: 12 }}>معاينة</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {preview && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>معاينة {selectedDay}</h3>
              <a href={`/print/day-closing?day=${selectedDay}`} target="_blank" rel="noreferrer" className="btn btn-outline" style={{ textDecoration: 'none', fontSize: 12 }}>طباعة ↗</a>
            </div>

            {preview.blockers?.length > 0 && (
              <div className="alert alert-error" style={{ marginBottom: 10 }}>
                {preview.blockers.map((b, i) => <div key={i}>• {b.message}</div>)}
              </div>
            )}
            {preview.reconcileWarning && (
              <div className="alert" style={{ background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', marginBottom: 10, fontSize: 12 }}>
                {preview.reconcileWarning}
              </div>
            )}

            <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
              <div>الفواتير: <strong>{preview.snapshot.invoices.count}</strong> • الصافي: <strong>{preview.snapshot.invoices.net}</strong></div>
              <div>صافي التحصيل: <strong>{preview.snapshot.collections.net}</strong> (نقدي: {preview.snapshot.collections.PAYMENT.CASH}، محافظ: {preview.snapshot.collections.PAYMENT.WALLET})</div>
              <div>إجمالي النقد المفروض وجوده (كل الموظفين): <strong>{preview.snapshot.cash.expected}</strong></div>
            </div>
            {(preview.snapshot.perEmployee || []).length > 0 && (
              <div className="table-wrap" style={{ overflowX: 'auto', marginBottom: 12 }}>
                <table className="table" style={{ fontSize: 13 }}>
                  <thead><tr><th>الموظف</th><th>نقدي</th><th>مسترد نقدي</th><th>محافظ</th><th>إجمالي المحصّل</th><th>النقد المفروض معه</th></tr></thead>
                  <tbody>
                    {preview.snapshot.perEmployee.map((e) => (
                      <tr key={e.userId}><td>{e.name}</td><td>{e.cashPayments}</td><td>{e.cashRefunds}</td><td>{e.walletTotal}</td><td><strong>{e.totalCollected}</strong></td><td><strong>{e.expectedCash}</strong></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {preview.canClose && (
              <div style={{ display: 'flex', gap: 8 }}>
                <input type="text" className="input" placeholder="ملاحظة الإقفال (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} />
                <button type="button" onClick={handleClose} className="btn btn-primary">إقفال اليوم (يشمل كل الموظفين)</button>
              </div>
            )}

            {user?.role === 'ADMIN' && preview.blockers?.some((b) => b.code === 'ALREADY_CLOSED') && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <input type="text" className="input" placeholder="سبب إعادة الفتح (3 أحرف على الأقل)" value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} />
                <button type="button" disabled={reopenReason.trim().length < 3} onClick={handleReopen} className="btn btn-outline" style={{ color: '#dc2626', borderColor: '#fca5a5' }}>إعادة فتح</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
