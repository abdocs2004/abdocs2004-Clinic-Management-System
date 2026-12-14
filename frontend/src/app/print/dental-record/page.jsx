'use client';

import { Suspense, useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { useSearchParams } from 'next/navigation';
import { api, requireRole } from '@/lib/api';
import DentalChart from '../../components/dental/DentalChart';
import { STATUS_LABELS_AR } from '../../components/dental/teethData';

function DentalRecordPrintContent() {
  const searchParams = useSearchParams();
  const patientId = searchParams.get('patient') || '';

  const [clinic, setClinic] = useState({ name: BRAND.name, phone: '', address: BRAND.address });
  const [patient, setPatient] = useState(null);
  const [chart, setChart] = useState({ dentitionMode: 'PERMANENT', teeth: {} });
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!requireRole('DOCTOR', 'ADMIN') || !patientId) return;
    Promise.all([
      api('/clinic/profile').catch(() => null),
      api(`/patients/${patientId}`),
      api(`/patients/${patientId}/dental/chart`),
      api(`/patients/${patientId}/timeline?types=dental&limit=100`).catch(() => ({ items: [] })),
    ])
      .then(([cl, pt, ch, tl]) => {
        if (cl) setClinic(cl);
        setPatient(pt);
        setChart(ch || { dentitionMode: 'PERMANENT', teeth: {} });
        const evs = Array.isArray(tl) ? tl : tl?.items || [];
        setTimeline(evs.filter((e) => e.type === 'dental'));
      })
      .catch((e) => setError(e.message || 'تعذر تحميل البيانات'))
      .finally(() => setLoading(false));
  }, [patientId]);

  const handlePrint = async () => {
    try {
      await api(`/patients/${patientId}/dental/print-log`, {
        method: 'POST',
        body: JSON.stringify({ type: 'RECORD' }),
      });
    } catch {}
    window.print();
  };

  if (loading) return <div style={{ padding: 24 }}>جارٍ التحضير للطباعة...</div>;
  if (error) return <div style={{ padding: 24, color: '#dc2626' }}>{error}</div>;

  // Group teeth by status for text summary
  const byStatus = {};
  for (const [fdi, st] of Object.entries(chart.teeth || {})) {
    if (!st.status || st.status === 'HEALTHY') continue;
    if (!byStatus[st.status]) byStatus[st.status] = [];
    byStatus[st.status].push(fdi);
  }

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
          <div style={{ fontWeight: 700, fontSize: 15 }}>سجل الأسنان</div>
          <div>تاريخ الطباعة: {new Date().toLocaleDateString('ar-EG')}</div>
        </div>
      </header>

      {patient && (
        <section style={{ display: 'flex', gap: 20, flexWrap: 'wrap', background: '#f8fafc', padding: 10, borderRadius: 6, marginBottom: 12, fontSize: 13 }}>
          <div><strong>المريض:</strong> {patient.fullName}</div>
          <div><strong>الرقم الطبي:</strong> {patient.serialNumber || '—'}</div>
          <div><strong>العمر:</strong> {patient.age ?? '—'}</div>
          <div><strong>النوع:</strong> {patient.gender === 'MALE' ? 'ذكر' : patient.gender === 'FEMALE' ? 'أنثى' : '—'}</div>
        </section>
      )}

      <DentalChart mode={chart.dentitionMode} teethStates={chart.teeth} printMode readOnly />

      {Object.keys(byStatus).length > 0 && (
        <div style={{ marginTop: 12, fontSize: 12, background: '#f8fafc', padding: 8, borderRadius: 6 }}>
          <strong>ملخص الحالات: </strong>
          {Object.entries(byStatus)
            .map(([st, fdis]) => `${STATUS_LABELS_AR[st] || st}: ${fdis.join('، ')}`)
            .join(' — ')}
        </div>
      )}

      <h3 style={{ marginTop: 16, marginBottom: 8, fontSize: 15 }}>السجل الزمني للأسنان</h3>
      <table className="table" style={{ fontSize: 12 }}>
        <thead>
          <tr>
            <th>التاريخ</th>
            <th>السن</th>
            <th>الإجراء / الشكوى</th>
            <th>الطبيب</th>
          </tr>
        </thead>
        <tbody>
          {timeline.map((ev) => (
            <tr key={ev.id}>
              <td>{new Date(ev.at).toLocaleDateString('ar-EG')}</td>
              <td>{ev.refs?.fdi || 'الفم كله'}</td>
              <td>{ev.title} {ev.summary ? `(${ev.summary})` : ''}</td>
              <td>{ev.actorName || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PrintDentalRecordPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>جارٍ التحميل...</div>}>
      <DentalRecordPrintContent />
    </Suspense>
  );
}
