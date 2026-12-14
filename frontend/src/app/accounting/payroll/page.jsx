'use client';

import { useEffect, useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api } from '../../../lib/api';

const CATEGORY_LABELS = {
  BASE: 'الراتب الأساسي',
  CONSULTATION: 'كشف',
  FOLLOW_UP: 'متابعة',
  ULTRASOUND: 'سونار',
  LAB: 'مختبر',
  RADIOLOGY: 'أشعة',
  DENTAL: 'أسنان',
  PROCEDURE: 'إجراء',
  OTHER: 'أخرى',
  SUPPLY_DEDUCTION: 'خصم المستلزمات',
  PROFIT: 'نسبة الدكتور',
};

export default function AccountingPayrollPreviewPage() {
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    api('/payroll/doctors')
      .then((res) => setDoctors(Array.isArray(res) ? res : res?.data || []))
      .catch(() => {});
  }, []);

  const handlePreview = async (e) => {
    e.preventDefault();
    if (!doctorId) return;
    setLoading(true);
    setErr('');
    setData(null);
    try {
      const res = await api(`/payroll/preview?doctor=${doctorId}&month=${month}`);
      setData(res?.data || res);
    } catch (e2) {
      setErr(e2.message || 'تعذر حساب المعاينة');
    } finally {
      setLoading(false);
    }
  };

  const fmtCents = (c) => (Number(c || 0) / 100).toFixed(2);

  return (
    <div className="container">
      <AccountingNav />
      <h1 style={{ marginBottom: 16 }}>معاينة رواتب وعمولات الأطباء</h1>

      <form className="card" onSubmit={handlePreview}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, alignItems: 'end' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>الطبيب</label>
            <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} required>
              <option value="">— اختر الطبيب —</option>
              {doctors.map((d) => (
                <option key={d.id || d._id} value={d.id || d._id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label>الشهر</label>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'جارٍ الحساب...' : 'معاينة الراتب'}
          </button>
        </div>
      </form>

      {err && <div className="card" style={{ background: '#f8d7da', color: '#721c24' }}>{err}</div>}

      {data && (
        <>
          <div className="stat-grid">
            <div className="stat-card" style={{ borderTopColor: '#28a745' }}>
              <div className="stat-value" style={{ color: '#28a745' }}>{fmtCents(data.summary.netPayCents)}</div>
              <div className="stat-label">صافي المستحق</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{fmtCents(data.summary.baseSalaryCents)}</div>
              <div className="stat-label">الراتب الأساسي</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{fmtCents(data.summary.grossCommissionCents)}</div>
              <div className="stat-label">إجمالي العمولات</div>
            </div>
            <div className="stat-card" style={{ borderTopColor: '#dc3545' }}>
              <div className="stat-value" style={{ color: '#dc3545' }}>
                {fmtCents(data.summary.refundClawbackCents + data.summary.supplyDeductionCents)}
              </div>
              <div className="stat-label">الخصومات والاسترداد</div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>ملخص حسب الفئة</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowDetails((v) => !v)}>
                {showDetails ? 'إخفاء التفاصيل' : `عرض التفاصيل (${data.lines.length} بند)`}
              </button>
            </div>
            <div style={{ width: '100%', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>الفئة</th>
                    <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>عدد البنود</th>
                    <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byCategory.map((c) => (
                    <tr key={c.category} style={{ borderBottom: '1px solid #f0f0f0' }}>
                      <td style={{ padding: 8 }}>{CATEGORY_LABELS[c.category] || c.category}</td>
                      <td style={{ padding: 8 }}>{c.count}</td>
                      <td style={{ padding: 8, fontWeight: 600 }}>{fmtCents(c.amountCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {showDetails && (
            <div className="card">
              <h2 style={{ marginBottom: 12, fontSize: 18 }}>السجل التفصيلي للبنود</h2>
              <div style={{ width: '100%', overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>النوع</th>
                      <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>الفاتورة</th>
                      <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>الوصف</th>
                      <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>الأساس</th>
                      <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>النسبة</th>
                      <th style={{ textAlign: 'right', padding: 8, borderBottom: '1px solid #ddd' }}>المبلغ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lines.map((l, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #f0f0f0' }}>
                        <td style={{ padding: 8 }}>{l.type}</td>
                        <td style={{ padding: 8 }}>{l.invoiceNumber || '—'}</td>
                        <td style={{ padding: 8 }}>{l.description || l.note || '—'}</td>
                        <td style={{ padding: 8 }}>{fmtCents(l.basisAmountCents)}</td>
                        <td style={{ padding: 8 }}>{(Number(l.percentBp || 0) / 100).toFixed(2)}%</td>
                        <td style={{ padding: 8, fontWeight: 600 }}>{fmtCents(l.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
