'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';

const money = (n) => Number(n || 0).toFixed(2);
const dt = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });
const todayKey = () => new Date().toLocaleDateString('en-CA');
const shiftDay = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };

/** ملف موظف الاستقبال: إجمالي تعاملاته (كشوفات، فواتير، تحصيل) لفترة محددة. path = مسار الـ API. */
export default function EmployeeProfileView({ path }) {
  const [from, setFrom] = useState(todayKey());
  const [to, setTo] = useState(todayKey());
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('payments');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    return api(`${path}?from=${from}&to=${to}`).then(setData).catch((e) => setError(e.message));
  }, [path, from, to]);
  useEffect(() => { load(); }, [load]);

  const preset = (days) => { setFrom(shiftDay(days)); setTo(todayKey()); };
  const s = data?.summary;

  return (
    <div>
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="row-wrap" style={{ gap: 8, alignItems: 'center' }}>
          <label>من <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>إلى <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => preset(0)}>اليوم</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => preset(6)}>7 أيام</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => preset(29)}>30 يومًا</button>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {!data ? <p style={{ textAlign: 'center', padding: 20 }}>جارٍ التحميل…</p> : (
        <>
          <h2 style={{ marginBottom: 10 }}>{data.employee.name}</h2>
          <div className="stats-grid">
            <div className="stat-card"><div className="stat-value">{s.visits}</div><div className="stat-label">كشوفات مسجّلة ({s.consultations} كشف / {s.followUps} إعادة)</div></div>
            <div className="stat-card"><div className="stat-value">{s.invoicesCount}</div><div className="stat-label">فواتير (إجمالي {money(s.invoicesTotal)})</div></div>
            <div className="stat-card" style={{ borderTopColor: '#28a745' }}><div className="stat-value">{money(s.net)}</div><div className="stat-label">صافي المحصّل</div></div>
            <div className="stat-card"><div className="stat-value">{money(s.cash)}</div><div className="stat-label">نقدي</div></div>
            <div className="stat-card"><div className="stat-value">{money(s.wallet)}</div><div className="stat-label">محافظ إلكترونية</div></div>
            <div className="stat-card" style={{ borderTopColor: '#dc3545' }}><div className="stat-value">{money(s.refunds)}</div><div className="stat-label">مستردّ</div></div>
          </div>

          {data.bySpecialty.length > 0 && (
            <div className="card" style={{ marginTop: 12 }}>
              <h3>التعاملات حسب التخصص</h3>
              <div className="table-wrap" style={{ overflowX: 'auto' }}>
                <table><thead><tr><th>التخصص</th><th>كشف</th><th>إعادة كشف</th></tr></thead>
                  <tbody>{data.bySpecialty.map((r) => <tr key={r.specialty}><td>{r.specialty}</td><td>{r.consultations}</td><td>{r.followUps}</td></tr>)}</tbody></table>
              </div>
            </div>
          )}

          <div className="tabs" style={{ marginTop: 12 }}>
            {[['payments', 'الدفعات'], ['invoices', 'الفواتير'], ['visits', 'الزيارات'], ['days', 'حسب اليوم']].map(([k, l]) => (
              <div key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</div>
            ))}
          </div>
          <div className="card table-wrap" style={{ overflowX: 'auto' }}>
            {tab === 'payments' && (data.payments.length === 0 ? <p className="muted">لا توجد دفعات</p> : (
              <table><thead><tr><th>الوقت</th><th>المريض</th><th>الفاتورة</th><th>النوع</th><th>الطريقة</th><th>المبلغ</th></tr></thead><tbody>
                {data.payments.map((p) => (
                  <tr key={p._id}><td>{dt(p.createdAt)}</td><td>{p.patient?.fullName}</td><td>{p.invoice?.number}</td>
                    <td>{p.type === 'REFUND' ? 'استرداد' : 'دفعة'}</td><td>{p.method === 'CASH' ? 'نقدي' : `محفظة${p.walletProvider ? ` (${p.walletProvider})` : ''}`}</td><td>{money(p.amount)}</td></tr>
                ))}</tbody></table>
            ))}
            {tab === 'invoices' && (data.invoices.length === 0 ? <p className="muted">لا توجد فواتير</p> : (
              <table><thead><tr><th>الرقم</th><th>التاريخ</th><th>المريض</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th></tr></thead><tbody>
                {data.invoices.map((i) => (
                  <tr key={i._id}><td>{i.number}</td><td>{dt(i.issuedAt)}</td><td>{i.patient?.fullName}</td><td>{money(i.total)}</td><td>{money(i.paidTotal)}</td><td>{money(i.balance)}</td></tr>
                ))}</tbody></table>
            ))}
            {tab === 'visits' && (data.visits.length === 0 ? <p className="muted">لا توجد زيارات</p> : (
              <table><thead><tr><th>الوقت</th><th>المريض</th><th>التخصص</th><th>الطبيب</th><th>النوع</th></tr></thead><tbody>
                {data.visits.map((v) => (
                  <tr key={v._id}><td>{dt(v.createdAt)}</td><td>{v.patient?.fullName}</td><td>{v.specialty?.name}</td><td>{v.doctor?.name}</td><td>{v.visitType === 'FOLLOW_UP' ? 'إعادة كشف' : 'كشف'}</td></tr>
                ))}</tbody></table>
            ))}
            {tab === 'days' && (data.byDay.length === 0 ? <p className="muted">لا توجد بيانات</p> : (
              <table><thead><tr><th>اليوم</th><th>نقدي</th><th>محافظ</th><th>مستردّ</th><th>الصافي</th></tr></thead><tbody>
                {data.byDay.map((d) => <tr key={d.day}><td>{d.day}</td><td>{money(d.cash)}</td><td>{money(d.wallet)}</td><td>{money(d.refunds)}</td><td><b>{money(d.net)}</b></td></tr>)}
              </tbody></table>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
