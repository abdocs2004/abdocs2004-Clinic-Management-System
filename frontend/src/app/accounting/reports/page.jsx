'use client';

import { useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api, getToken, requireRole } from '@/lib/api';
import { useEffect } from 'react';

export default function AccountingReportsPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [type, setType] = useState('revenue');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [basis, setBasis] = useState('sales');
  const [groupBy, setGroupBy] = useState('day');
  const [doctorBasis, setDoctorBasis] = useState('performed');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    requireRole('ACCOUNTANT', 'ADMIN');
  }, []);

  const buildUrl = (format = '') => {
    const p = new URLSearchParams();
    if (type === 'revenue') {
      p.set('from', from);
      p.set('to', to);
      p.set('basis', basis);
      p.set('groupBy', groupBy);
      p.set('doctorBasis', doctorBasis);
    } else if (type === 'outstanding') {
      p.set('asOf', to);
    } else {
      p.set('from', from);
      p.set('to', to);
    }
    if (format) p.set('format', format);
    return `/reports/${type}?${p.toString()}`;
  };

  const runReport = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api(buildUrl());
      setData(res);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const exportCsv = async () => {
    setError('');
    try {
      const token = getToken();
      const res = await fetch(`/api/v1${buildUrl('csv')}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'فشل التصدير');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-${from}-to-${to}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { setError(e.message); }
  };

  const maxGroup = data?.groups?.length ? Math.max(...data.groups.map((g) => g.amount || 0), 1) : 1;

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 14 }}>التقارير المالية</h1>
      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

      <div className="card" style={{ marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <div>
          <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>التقرير</label>
          <select className="input" value={type} onChange={(e) => { setType(e.target.value); setData(null); }}>
            <option value="revenue">الإيرادات (مبيعات / تحصيل)</option>
            <option value="outstanding">المستحقات والديون</option>
            <option value="shifts">الورديات والفروق</option>
            <option value="discounts">الخصومات</option>
            <option value="voids-refunds">الإلغاءات والاستردادات</option>
          </select>
        </div>
        {type !== 'outstanding' && (
          <div>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>من</label>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
        )}
        <div>
          <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>{type === 'outstanding' ? 'بتاريخ' : 'إلى'}</label>
          <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {type === 'revenue' && (
          <>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الأساس</label>
              <select className="input" value={basis} onChange={(e) => setBasis(e.target.value)}>
                <option value="sales">المبيعات</option>
                <option value="collections">التحصيل</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>التجميع</label>
              <select className="input" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                <option value="day">باليوم</option>
                <option value="month">بالشهر</option>
                {basis === 'sales' ? (
                  <>
                    <option value="category">بالفئة</option>
                    <option value="doctor">بالطبيب</option>
                  </>
                ) : (
                  <option value="method">بطريقة الدفع</option>
                )}
              </select>
            </div>
            {basis === 'sales' && groupBy === 'doctor' && (
              <div>
                <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الطبيب</label>
                <select className="input" value={doctorBasis} onChange={(e) => setDoctorBasis(e.target.value)}>
                  <option value="performed">المنفّذ</option>
                  <option value="ordered">الطالب</option>
                </select>
              </div>
            )}
          </>
        )}
        <button type="button" onClick={runReport} disabled={loading} className="btn btn-primary">{loading ? 'جارٍ العرض...' : 'عرض'}</button>
        <button type="button" onClick={exportCsv} className="btn btn-outline">تصدير CSV</button>
      </div>

      {data && type === 'revenue' && (
        <div className="card">
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>الإجمالي: {data.total}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {(data.groups || []).map((g) => (
              <div key={g.key} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 140, fontSize: 13 }}>{g.label}</div>
                <div style={{ flex: 1, background: '#f1f5f9', borderRadius: 6, height: 18, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.round(((g.amount || 0) / maxGroup) * 100)}%`, background: '#2563eb', height: '100%' }} />
                </div>
                <div style={{ width: 90, fontSize: 13, fontWeight: 700, textAlign: 'left' }}>{g.amount}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {data && type !== 'revenue' && (
        <div className="card">
          <pre style={{ fontSize: 12, overflowX: 'auto', margin: 0 }}>{JSON.stringify(data, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}
