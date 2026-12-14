'use client';
import { useCallback, useEffect, useState } from 'react';
import { apiPaginated } from '../../lib/api';
import { WALLET_PROVIDERS, methodLabel, walletLabel, money } from '../../lib/payments';
import { useLiveRefresh } from './useLiveRefresh';

/** All patients' payments with method/amount and the total collected (per shift for reception). */
export default function PaymentsView({ restricted = false }) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pages: 1, total: 0, totals: null, shift: null });
  const [page, setPage] = useState(1);
  const [method, setMethod] = useState('');
  const [provider, setProvider] = useState('');
  const [type, setType] = useState('');
  const [day, setDay] = useState('');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ page: String(page), limit: '30' });
    if (method) qs.set('method', method);
    if (provider) qs.set('provider', provider);
    if (type) qs.set('type', type);
    if (day && !restricted) qs.set('day', day);
    if (q.trim()) qs.set('q', q.trim());
    try {
      const { data, meta: m } = await apiPaginated(`/payments?${qs}`);
      setRows(data || []);
      const total = m?.total || 0;
      setMeta({ ...m, pages: Math.max(1, Math.ceil(total / (m?.limit || 30))) });
      setError('');
    } catch (e) { setError(e.message); }
  }, [page, method, provider, type, day, q, restricted]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useLiveRefresh(['billing.changed'], load);

  const t = meta.totals;
  const shift = meta.shift;

  return (
    <div>
      {restricted && (
        <div className="alert" style={{ background: shift ? '#f0fdf4' : '#fffbeb', color: '#1f2937', borderColor: shift ? '#86efac' : '#fcd34d' }}>
          {shift
            ? <>وردية: <b>{shift.employeeName || '—'}</b> — إجمالي المحصّل في الوردية: <b>{money(shift.summary?.totalCollected)}</b> (نقدي {money(shift.summary?.cashPayments)} / محافظ {money(shift.summary?.walletTotal)})</>
            : 'لا توجد وردية مفتوحة. افتح وردية لعرض مدفوعاتها.'}
        </div>
      )}

      {t && (
        <div className="stat-grid">
          <div className="stat-card"><div className="stat-value">{money(t.net)}</div><div className="stat-label">الصافي المحصّل</div></div>
          <div className="stat-card" style={{ borderTopColor: '#28a745' }}><div className="stat-value">{money(t.cash)}</div><div className="stat-label">نقدي</div></div>
          <div className="stat-card" style={{ borderTopColor: '#6f42c1' }}><div className="stat-value">{money(t.wallet)}</div><div className="stat-label">محافظ إلكترونية</div></div>
          <div className="stat-card" style={{ borderTopColor: '#17a2b8' }}><div className="stat-value">{t.count}</div><div className="stat-label">عدد العمليات</div></div>
        </div>
      )}
      {t && Object.keys(t.byProvider || {}).length > 0 && (
        <div className="card">
          <b>تفصيل المحافظ:</b>
          <div className="row-wrap" style={{ marginTop: 6 }}>
            {Object.entries(t.byProvider).map(([k, v]) => <span key={k} className="badge badge-muted">{walletLabel(k)}: {money(v)}</span>)}
          </div>
        </div>
      )}

      <div className="card">
        <div className="grid-auto">
          <input type="text" placeholder="بحث باسم المريض أو رقمه" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          {!restricted && <input type="date" value={day} onChange={(e) => { setDay(e.target.value); setPage(1); }} />}
          <select value={method} onChange={(e) => { setMethod(e.target.value); setProvider(''); setPage(1); }}>
            <option value="">كل طرق الدفع</option>
            <option value="CASH">نقدي</option>
            <option value="WALLET">محافظ إلكترونية</option>
          </select>
          {method === 'WALLET' && (
            <select value={provider} onChange={(e) => { setProvider(e.target.value); setPage(1); }}>
              <option value="">كل المحافظ</option>
              {WALLET_PROVIDERS.map((w) => <option key={w.key} value={w.key}>{w.label}</option>)}
            </select>
          )}
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">دفع واسترداد</option>
            <option value="PAYMENT">دفع</option>
            <option value="REFUND">استرداد</option>
          </select>
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr><th>الإيصال</th><th>الوقت</th><th>المريض</th><th>الفاتورة</th><th>الطريقة</th><th>المبلغ</th><th>الموظف</th><th></th></tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد مدفوعات</td></tr>}
              {rows.map((p) => (
                <tr key={p._id}>
                  <td>{p.number}</td>
                  <td>{new Date(p.createdAt).toLocaleString('ar-EG')}</td>
                  <td>{p.patient?.fullName || '—'}</td>
                  <td>{p.invoice?.number || '—'}</td>
                  <td>{methodLabel(p.method, p.walletProvider)}{p.type === 'REFUND' && <span className="badge badge-urgent" style={{ marginInlineStart: 6 }}>استرداد</span>}</td>
                  <td style={{ fontWeight: 700 }}>{p.type === 'REFUND' ? '-' : ''}{money(p.amount)}</td>
                  <td>{p.shift?.employeeName || p.receivedBy?.name || '—'}</td>
                  <td><a href={`/print/receipt?payment=${p._id}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm" style={{ textDecoration: 'none' }}>إيصال</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: 10 }}>
          <span className="muted">الإجمالي: {meta.total} | صفحة {page} من {meta.pages}</span>
          <div className="row-wrap">
            <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>السابق</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page >= meta.pages} onClick={() => setPage(page + 1)}>التالي</button>
          </div>
        </div>
      </div>
    </div>
  );
}
