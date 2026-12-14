'use client';

import { Suspense, useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { useSearchParams } from 'next/navigation';
import { api, requireRole } from '@/lib/api';

function TreatmentPlanPrintContent() {
  const searchParams = useSearchParams();
  const patientId = searchParams.get('patient') || '';

  const [clinic, setClinic] = useState({ name: BRAND.name, phone: '', address: BRAND.address, currency: 'ج.م' });
  const [patient, setPatient] = useState(null);
  const [plan, setPlan] = useState({ items: [], totals: { total: 0, doneTotal: 0, remainingTotal: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!requireRole('DOCTOR', 'ADMIN') || !patientId) return;
    Promise.all([
      api('/clinic/profile').catch(() => null),
      api(`/patients/${patientId}`),
      api(`/patients/${patientId}/dental/plan`),
    ])
      .then(([cl, pt, pl]) => {
        if (cl) setClinic(cl);
        setPatient(pt);
        setPlan(pl || { items: [], totals: { total: 0, doneTotal: 0, remainingTotal: 0 } });
      })
      .catch((e) => setError(e.message || 'تعذر تحميل خطة العلاج'))
      .finally(() => setLoading(false));
  }, [patientId]);

  const handlePrint = async () => {
    try {
      await api(`/patients/${patientId}/dental/print-log`, {
        method: 'POST',
        body: JSON.stringify({ type: 'PLAN' }),
      });
    } catch {}
    window.print();
  };

  if (loading) return <div style={{ padding: 24 }}>جارٍ التحضير للطباعة...</div>;
  if (error) return <div style={{ padding: 24, color: '#dc2626' }}>{error}</div>;

  const activeItems = (plan.items || []).filter((it) => it.status !== 'CANCELLED');
  const cur = clinic.currency || 'ج.م';

  return (
    <div dir="rtl" style={{ maxWidth: 900, margin: '0 auto', padding: 20, background: '#fff', color: '#0f172a' }}>
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print {
          .no-print { display: none !important; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <button type="button" onClick={() => window.history.back()} className="btn btn-outline">رجوع</button>
        <button type="button" onClick={handlePrint} className="btn btn-primary">طباعة</button>
      </div>

      <header style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #0f172a', paddingBottom: 10, marginBottom: 14 }}>
        <div>
          <img src={BRAND.logo} alt="" style={{ height: 56, width: 'auto', display: 'block', marginBottom: 4 }} />
          <h1 style={{ margin: 0, fontSize: 20 }}>{clinic.name}</h1>
          {clinic.address && <div style={{ fontSize: 12, color: '#475569' }}>{clinic.address}</div>}
          {clinic.phone && <div style={{ fontSize: 12, color: '#475569' }}>هاتف: {clinic.phone}</div>}
        </div>
        <div style={{ textAlign: 'left', fontSize: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>خطة علاج الأسنان</div>
          <div>تاريخ الطباعة: {new Date().toLocaleDateString('ar-EG')}</div>
        </div>
      </header>

      {patient && (
        <section style={{ display: 'flex', gap: 20, flexWrap: 'wrap', background: '#f8fafc', padding: 10, borderRadius: 6, marginBottom: 14, fontSize: 13 }}>
          <div><strong>المريض:</strong> {patient.fullName}</div>
          <div><strong>الرقم الطبي:</strong> {patient.serialNumber || '—'}</div>
          <div><strong>العمر:</strong> {patient.age ?? '—'}</div>
        </section>
      )}

      <table className="table" style={{ fontSize: 13 }}>
        <thead>
          <tr>
            <th>المرحلة</th>
            <th>السن</th>
            <th>الإجراء</th>
            <th>الأسطح</th>
            <th>الكمية</th>
            <th>السعر</th>
            <th>الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {activeItems.map((it) => (
            <tr key={it._id}>
              <td>المرحلة {it.phase || 1}</td>
              <td>{it.scope === 'MOUTH' ? 'الفم كله' : it.fdi}</td>
              <td>{it.procedureName}</td>
              <td>{it.surfaces?.length ? it.surfaces.join('-') : '—'}</td>
              <td>{it.quantity}</td>
              <td>{it.unitPrice} {cur}</td>
              <td>{(it.quantity || 1) * (it.unitPrice || 0)} {cur}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ marginTop: 14, display: 'flex', gap: 24, fontSize: 14, fontWeight: 700 }}>
        <div>إجمالي الخطة: {plan.totals?.total ?? 0} {cur}</div>
        <div>المنفذ: {plan.totals?.doneTotal ?? 0} {cur}</div>
        <div>المتبقي: {plan.totals?.remainingTotal ?? 0} {cur}</div>
      </div>

      <p style={{ fontSize: 12, color: '#64748b', marginTop: 12 }}>هذا تقدير قابل للتغيير حسب التقييم السريري أثناء الجلسات.</p>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, paddingTop: 12, fontSize: 13 }}>
        <div>توقيع الطبيب: ______________________</div>
        <div>توقيع المريض: ______________________</div>
      </div>
    </div>
  );
}

export default function PrintTreatmentPlanPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>جارٍ التحضير...</div>}>
      <TreatmentPlanPrintContent />
    </Suspense>
  );
}
