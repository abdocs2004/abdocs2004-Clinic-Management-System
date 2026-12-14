'use client';

import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';

export default function DoctorPayrollPage() {
  const [statements, setStatements] = useState([]);
  const [preview, setPreview] = useState(null);
  const [month, setMonth] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/payroll/my-statements')
      .then((res) => {
        const d = res?.data || res;
        if (Array.isArray(d)) {
          setStatements(d);
        } else {
          setStatements(d?.statements || []);
          setPreview(d?.preview || null);
          setMonth(d?.month || '');
        }
      })
      .catch((e) => setErr(e.message || 'تعذر تحميل كشوف الرواتب'))
      .finally(() => setLoading(false));
  }, []);

  const fmtCents = (c) => (Number(c || 0) / 100).toFixed(2);

  return (
    <div className="container">
      <h1 style={{ marginBottom: 16 }}>كشوف رواتبي</h1>
      {err && <div className="card" style={{ background: '#f8d7da', color: '#721c24' }}>{err}</div>}
      {preview && (
        <div className="card">
          <h2 style={{ marginBottom: 12, fontSize: 18 }}>
            معاينة الشهر الحالي ({month}) — {preview.doctor?.name || 'الطبيب'}
          </h2>
          <div className="stat-grid">
            <div className="stat-card" style={{ borderTopColor: '#28a745' }}>
              <div className="stat-value" style={{ color: '#28a745' }}>{fmtCents(preview.summary?.netPayCents)}</div>
              <div className="stat-label">صافي المستحق المتوقع</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{fmtCents(preview.summary?.baseSalaryCents)}</div>
              <div className="stat-label">الراتب الأساسي</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{fmtCents(preview.summary?.grossCommissionCents)}</div>
              <div className="stat-label">نسبة الأرباح</div>
            </div>
          </div>
        </div>
      )}
      <div className="card">
        <h2 style={{ marginBottom: 12, fontSize: 18 }}>الكشوف الشهرية المعتمدة</h2>
        {loading ? (
          <p>جارٍ التحميل...</p>
        ) : statements.length === 0 ? (
          <p style={{ color: '#666' }}>لا توجد كشوف رواتب معتمدة بعد.</p>
        ) : (
          <div style={{ width: '100%', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>الشهر</th>
                  <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>الإصدار</th>
                  <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>الراتب الأساسي</th>
                  <th style={{ textAlign: "right", padding: 8, borderBottom: "1px solid #ddd" }}>نسبة الأرباح</th>
                  <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>صافي المستحق</th>
                  <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {statements.map((s) => (
                  <tr key={s._id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                    <td style={{ padding: 8 }}>{s.month}</td>
                    <td style={{ padding: 8 }}>#{s.revision}</td>
                    <td style={{ padding: 8 }}>{fmtCents(s.summary?.baseSalaryCents)}</td>
                    <td style={{ padding: 8 }}>{fmtCents(s.summary?.grossCommissionCents)}</td>
                    <td style={{ padding: 8, fontWeight: 700, color: '#28a745' }}>{fmtCents(s.summary?.netPayCents)}</td>
                    <td style={{ padding: 8, display: 'flex', gap: 6 }}>
                      <a href={`/print/payroll-statement?id=${s._id}`} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                        طباعة
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
