'use client';

import { useCallback, useEffect, useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api, requireRole, openPdf } from '@/lib/api';
import { WALLET_PROVIDERS } from '@/lib/payments';

const STATUS_LABELS = { DRAFT: 'مسودة', ISSUED: 'صادرة', PAID: 'مدفوعة', VOID: 'ملغاة' };

export default function AccountingInvoicesPage() {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0 });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [hasBalance, setHasBalance] = useState(false);
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState(null);
  const [refundOpen, setRefundOpen] = useState(false);
  const [refAmount, setRefAmount] = useState('');
  const [refMethod, setRefMethod] = useState('CASH');
  const [refProvider, setRefProvider] = useState('');
  const [refReason, setRefReason] = useState('');

  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [msg, setMsg] = useState(null);

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (q.trim()) params.set('q', q.trim());
      if (status) params.set('status', status);
      if (hasBalance) params.set('hasBalance', '1');
      const res = await api(`/invoices?${params.toString()}`);
      const list = Array.isArray(res) ? res : res?.data || [];
      setItems(list);
      if (res?.meta) setMeta(res.meta);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [q, status, hasBalance]);

  useEffect(() => {
    if (requireRole('ACCOUNTANT', 'ADMIN')) load(1);
  }, [load]);

  const openDetails = async (id) => {
    setMsg(null);
    const full = await api(`/invoices/${id}`);
    setSelected(full);
  };

  const handleRefund = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api(`/invoices/${selected._id}/refunds`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(refAmount), method: refMethod, ...(refMethod === 'WALLET' ? { walletProvider: refProvider } : {}), reason: refReason.trim() }),
      });
      setRefundOpen(false);
      setRefAmount('');
      setRefReason('');
      await openDetails(selected._id);
      await load(meta.page);
      setMsg({ type: 'success', text: 'تم تسجيل الاسترداد' });
    } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  const handleVoid = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      await api(`/invoices/${selected._id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      setVoidOpen(false);
      setVoidReason('');
      await openDetails(selected._id);
      await load(meta.page);
      setMsg({ type: 'success', text: 'تم إلغاء الفاتورة' });
    } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  const netPaid = selected ? (selected.paidTotal || 0) - (selected.refundedTotal || 0) : 0;

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 14 }}>إدارة الفواتير</h1>

      {msg && <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: 12 }}>{msg.text}</div>}

      <div className="card" style={{ marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="text" className="input" style={{ width: 180 }} placeholder="بحث برقم الفاتورة..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 140 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <input type="checkbox" checked={hasBalance} onChange={(e) => setHasBalance(e.target.checked)} />
          عليها رصيد فقط
        </label>
        <button type="button" onClick={() => load(1)} className="btn btn-primary" style={{ padding: '6px 14px' }}>بحث</button>
      </div>

      <div className="card">
        {loading ? <p>جارٍ التحميل...</p> : (
          <table className="table">
            <thead>
              <tr><th>الرقم</th><th>المريض</th><th>الحالة</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>إجراء</th></tr>
            </thead>
            <tbody>
              {items.map((inv) => (
                <tr key={inv._id}>
                  <td>{inv.number || 'مسودة'}</td>
                  <td>{inv.patient?.fullName || '—'}</td>
                  <td><span className="badge">{STATUS_LABELS[inv.status] || inv.status}</span></td>
                  <td>{inv.total}</td>
                  <td>{inv.paidTotal}</td>
                  <td>{inv.balance}</td>
                  <td><button type="button" onClick={() => openDetails(inv._id)} className="btn btn-outline" style={{ padding: '3px 10px', fontSize: 12 }}>تفاصيل</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {selected && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 680, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>فاتورة {selected.number || 'مسودة'} — {selected.patient?.fullName}</h3>
              <button type="button" onClick={() => setSelected(null)} className="btn btn-outline">إغلاق</button>
            </div>
            <div style={{ fontSize: 13, marginBottom: 10 }}>
              الإجمالي: <strong>{selected.total}</strong> • المدفوع: <strong>{selected.paidTotal}</strong> • المسترد: <strong>{selected.refundedTotal}</strong> • المتبقي: <strong>{selected.balance}</strong>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {netPaid > 0 && selected.status !== 'VOID' && (
                <button type="button" onClick={() => { setRefAmount(String(netPaid)); setRefundOpen(true); }} className="btn btn-outline" style={{ fontSize: 12 }}>استرداد</button>
              )}
              {selected.status !== 'VOID' && (
                <button
                  type="button"
                  disabled={netPaid > 0}
                  title={netPaid > 0 ? 'يلزم استرداد كامل المدفوعات قبل الإلغاء' : ''}
                  onClick={() => setVoidOpen(true)}
                  className="btn btn-outline"
                  style={{ color: '#dc2626', borderColor: '#fca5a5', fontSize: 12 }}
                >
                  إلغاء الفاتورة
                </button>
              )}
              {selected.status !== 'DRAFT' && (
                <button type="button" className="btn btn-outline" style={{ fontSize: 12 }} onClick={() => openPdf(`/invoices/${selected._id}/pdf`).catch((x) => alert(x.message))}>فاتورة PDF</button>
              )}
            </div>

            {refundOpen && (
              <form onSubmit={handleRefund} style={{ background: '#fff7ed', padding: 10, borderRadius: 8, marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong>تسجيل استرداد (الحد الأقصى: {netPaid})</strong>
                <input type="number" className="input" min={0.01} max={netPaid} step="0.01" required value={refAmount} onChange={(e) => setRefAmount(e.target.value)} />
                <select className="input" value={refMethod} onChange={(e) => setRefMethod(e.target.value)}>
                  <option value="CASH">نقدي</option>
                  <option value="WALLET">محفظة إلكترونية</option>
                </select>
                {refMethod === 'WALLET' && (
                  <select className="input" required value={refProvider} onChange={(e) => setRefProvider(e.target.value)}>
                    <option value="">— المحفظة —</option>
                    {WALLET_PROVIDERS.map((w) => <option key={w.key} value={w.key}>{w.label}</option>)}
                  </select>
                )}
                <input type="text" className="input" minLength={3} required placeholder="سبب الاسترداد" value={refReason} onChange={(e) => setRefReason(e.target.value)} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setRefundOpen(false)} className="btn btn-outline">إلغاء</button>
                  <button type="submit" className="btn btn-primary">تأكيد الاسترداد</button>
                </div>
              </form>
            )}

            {voidOpen && (
              <form onSubmit={handleVoid} style={{ background: '#fef2f2', padding: 10, borderRadius: 8, marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong>إلغاء الفاتورة</strong>
                <input type="text" className="input" minLength={3} required placeholder="سبب الإلغاء (3 أحرف على الأقل)" value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setVoidOpen(false)} className="btn btn-outline">تراجع</button>
                  <button type="submit" className="btn btn-primary" style={{ background: '#dc2626', borderColor: '#dc2626' }}>تأكيد الإلغاء</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
