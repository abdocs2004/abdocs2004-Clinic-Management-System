'use client';

import { Suspense, useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { useSearchParams } from 'next/navigation';
import { api } from '../../../lib/api';

function PrintStatementInner() {
  const sp = useSearchParams();
  const id = sp.get('id');
  const [stmt, setStmt] = useState(null);
  const [clinic, setClinic] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!id) return;
    Promise.all([
      api(`/payroll/statements/${id}`),
      api('/clinic/profile').catch(() => null),
    ])
      .then(([sRes, cRes]) => {
        setStmt(sRes?.data || sRes);
        setClinic(cRes?.data || cRes);
      })
      .catch((e) => setErr(e.message || 'تعذر تحميل الكشف'));
  }, [id]);

  if (err) return <div className="container"><p style={{ color: '#c0392b' }}>{err}</p></div>;
  if (!stmt) return <div className="container"><p>جارٍ التحميل...</p></div>;

  const fmtCents = (c) => (Number(c || 0) / 100).toFixed(2);

  return (
    <div className="container" style={{ maxWidth: 800, background: '#fff', padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #333', paddingBottom: 12, marginBottom: 16 }}>
        <div>
          <img src={BRAND.logo} alt="" style={{ height: 56, width: 'auto', display: 'block', marginBottom: 4 }} />
          <h2 style={{ margin: 0 }}>{clinic?.name || BRAND.name}</h2>
          {clinic?.phone && <div style={{ fontSize: 13, color: '#555' }}>{clinic.phone}</div>}
        </div>
        <div style={{ textAlign: 'left' }}>
          <h3 style={{ margin: 0 }}>كشف راتب طبيب</h3>
          <div style={{ fontSize: 13 }}>الشهر: {stmt.month} (إصدار #{stmt.revision})</div>
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <strong>الطبيب:</strong> {stmt.doctor?.name || '—'}
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 16 }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>البيان</th>
            <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>المبلغ</th>
          </tr>
        </thead>
        <tbody>
          <tr><td style={{ padding: 8 }}>الراتب الأساسي</td><td style={{ padding: 8 }}>{fmtCents(stmt.summary?.baseSalaryCents)}</td></tr>
          <tr><td style={{ padding: 8 }}>إجمالي العمولات</td><td style={{ padding: 8 }}>{fmtCents(stmt.summary?.grossCommissionCents)}</td></tr>
          <tr><td style={{ padding: 8 }}>الاستردادات وخصم المستلزمات</td><td style={{ padding: 8 }}>{fmtCents((stmt.summary?.refundClawbackCents || 0) + (stmt.summary?.supplyDeductionCents || 0))}</td></tr>
          <tr><td style={{ padding: 8 }}>المكافآت</td><td style={{ padding: 8 }}>{fmtCents(stmt.summary?.bonusCents)}</td></tr>
          <tr><td style={{ padding: 8 }}>السلف والجزاءات</td><td style={{ padding: 8 }}>{fmtCents(stmt.summary?.adjustmentDeductionCents)}</td></tr>
          <tr style={{ fontWeight: 700, borderTop: '2px solid #333' }}>
            <td style={{ padding: 8 }}>صافي المستحق</td>
            <td style={{ padding: 8 }}>{fmtCents(stmt.summary?.netPayCents)}</td>
          </tr>
        </tbody>
      </table>

      <button type="button" className="btn btn-primary" onClick={() => window.print()}>طباعة</button>
    </div>
  );
}

export default function PrintPayrollStatementPage() {
  return (
    <Suspense fallback={<div className="container">جارٍ التحميل...</div>}>
      <PrintStatementInner />
    </Suspense>
  );
}
