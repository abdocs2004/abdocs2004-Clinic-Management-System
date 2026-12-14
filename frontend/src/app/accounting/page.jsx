'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AccountingNav from './components/AccountingNav';
import { api, requireRole } from '@/lib/api';
import { useLiveRefresh } from '../components/useLiveRefresh';

export default function AccountingDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api('/accounting/dashboard');
      setData(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (requireRole('ACCOUNTANT', 'ADMIN')) load();
  }, [load]);

  useLiveRefresh(['billing.changed'], load);

  const today = data?.today || {};
  const alerts = data?.alerts || [];

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 16 }}>لوحة المحاسبة</h1>

      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

      {alerts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          {alerts.map((a) => (
            <div
              key={a.code}
              className="alert"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: a.severity === 'critical' ? '#fef2f2' : a.severity === 'warning' ? '#fffbeb' : '#eff6ff',
                border: `1px solid ${a.severity === 'critical' ? '#fca5a5' : a.severity === 'warning' ? '#fcd34d' : '#93c5fd'}`,
                color: a.severity === 'critical' ? '#991b1b' : a.severity === 'warning' ? '#92400e' : '#1e40af',
              }}
            >
              <span>{a.message}</span>
              {a.link && (
                <Link href={a.link} className="btn btn-outline" style={{ padding: '3px 10px', fontSize: 12, textDecoration: 'none' }}>
                  عرض
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <p>جارٍ التحميل...</p>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 18 }}>
            <div className="card"><div style={{ fontSize: 12, color: '#64748b' }}>مبيعات اليوم</div><strong style={{ fontSize: 18 }}>{today.sales ?? 0}</strong></div>
            <div className="card"><div style={{ fontSize: 12, color: '#64748b' }}>صافي التحصيل</div><strong style={{ fontSize: 18 }}>{today.collections?.net ?? 0}</strong></div>
            <div className="card"><div style={{ fontSize: 12, color: '#64748b' }}>نقدي / محافظ</div><div style={{ fontSize: 13, fontWeight: 700 }}>{today.collections?.CASH ?? 0} / {today.collections?.WALLET ?? 0}</div></div>
            <div className="card"><div style={{ fontSize: 12, color: '#64748b' }}>فواتير اليوم</div><strong style={{ fontSize: 18 }}>{today.invoicesCount ?? 0}</strong></div>
            <div className="card"><div style={{ fontSize: 12, color: '#64748b' }}>موظفون لديهم تعاملات اليوم</div><strong style={{ fontSize: 18 }}>{data?.openShiftsCount ?? 0}</strong></div>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>أدراج اليوم لكل موظف ({(data?.openShifts || []).length})</h3>
            {(data?.openShifts || []).length === 0 ? (
              <p style={{ color: '#94a3b8', fontSize: 13 }}>لا توجد تعاملات مالية اليوم.</p>
            ) : (
              <div className="table-wrap">
                <table className="table" style={{ fontSize: 13 }}>
                  <thead><tr><th>الموظف</th><th>أول عملية</th><th>نقدي</th><th>محافظ</th><th>إجمالي المحصّل</th><th>النقد المتوقع</th></tr></thead>
                  <tbody>
                    {data.openShifts.map((s) => (
                      <tr key={s._id}>
                        <td>{s.employeeName}</td>
                        <td>{new Date(s.openedAt).toLocaleString('ar-EG')}</td>
                        <td>{s.cashPayments}</td>
                        <td>{s.walletTotal}</td>
                        <td><strong>{s.totalCollected}</strong></td>
                        <td>{s.expectedCash}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>آخر الفواتير</h3>
              <table className="table" style={{ fontSize: 13 }}>
                <thead><tr><th>الرقم</th><th>المريض</th><th>الإجمالي</th><th>المتبقي</th></tr></thead>
                <tbody>
                  {(data?.recentInvoices || []).map((inv) => (
                    <tr key={inv._id}>
                      <td>{inv.number || 'مسودة'}</td>
                      <td>{inv.patient?.fullName || '—'}</td>
                      <td>{inv.total}</td>
                      <td>{inv.balance}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
