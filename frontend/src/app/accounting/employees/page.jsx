'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AccountingNav from '../components/AccountingNav';
import { api, requireRole } from '@/lib/api';

const money = (n) => Number(n || 0).toFixed(2);
const todayKey = () => new Date().toLocaleDateString('en-CA');
const shiftDay = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };

export default function EmployeesReportPage() {
  const [from, setFrom] = useState(todayKey());
  const [to, setTo] = useState(todayKey());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/reports/employees?from=${from}&to=${to}`).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), [from, to]);
  useEffect(() => { if (requireRole('ACCOUNTANT', 'ADMIN')) load(); }, [load]);
  const preset = (n) => { setFrom(shiftDay(n)); setTo(todayKey()); };

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 16 }}>موظفو الاستقبال — إجمالي التعاملات</h1>
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
            <span>من</span>
            <input type="date" className="input" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
            <span>إلى</span>
            <input type="date" className="input" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => preset(0)}>اليوم</button>
          <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => preset(6)}>7 أيام</button>
          <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => preset(29)}>30 يومًا</button>
        </div>
      </div>
      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}
      {!data ? <p style={{ textAlign: 'center', padding: 20 }}>جارٍ التحميل…</p> : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>الموظف</th><th>كشوفات</th><th>فواتير</th><th>إجمالي الفواتير</th><th>نقدي</th><th>محافظ</th><th>مستردّ</th><th>صافي المحصّل</th><th></th></tr></thead>
            <tbody>
              {data.employees.map((e) => (
                <tr key={e.userId} style={{ opacity: e.active === false ? 0.6 : 1 }}>
                  <td>{e.name}</td><td>{e.visits}</td><td>{e.invoicesCount}</td><td>{money(e.invoicesTotal)}</td>
                  <td>{money(e.cash)}</td><td>{money(e.wallet)}</td><td>{money(e.refunds)}</td><td><b>{money(e.net)}</b></td>
                  <td><Link href={`/accounting/employees/${e.userId}`} className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12, textDecoration: 'none', whiteSpace: 'nowrap' }}>ملف الموظف</Link></td>
                </tr>
              ))}
              {data.employees.length === 0 && <tr><td colSpan="9" style={{ textAlign: 'center' }}>لا يوجد موظفو استقبال (أضفهم من إدارة المستخدمين)</td></tr>}
            </tbody>
            <tfoot><tr><th>الإجمالي</th><th>{data.totals.visits}</th><th>{data.totals.invoicesCount}</th><th></th><th>{money(data.totals.cash)}</th><th>{money(data.totals.wallet)}</th><th></th><th>{money(data.totals.net)}</th><th></th></tr></tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
