'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, can, getUser } from '@/lib/api';
import DentalChart from '../dental/DentalChart';
import TreatmentPlanPanel from '../../doctor/components/dental/TreatmentPlanPanel';
import { toothLabelAr } from '../dental/teethData';

export default function PatientDentalTab({ patientId }) {
  const [chart, setChart] = useState({ dentitionMode: 'PERMANENT', teeth: {}, hasData: false });
  const [asOf, setAsOf] = useState('');
  const [selectedFdi, setSelectedFdi] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState('');
  const [error, setError] = useState('');

  const user = getUser();
  const isAdminVoid = can(user, 'dental:void-admin');

  const loadChart = useCallback(async () => {
    try {
      const q = asOf ? `?asOf=${encodeURIComponent(asOf)}` : '';
      const ch = await api(`/patients/${patientId}/dental/chart${q}`);
      setChart(ch || { dentitionMode: 'PERMANENT', teeth: {}, hasData: false });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [patientId, asOf]);

  useEffect(() => {
    loadChart();
  }, [loadChart]);

  useEffect(() => {
    if (!selectedFdi) {
      setHistory([]);
      return;
    }
    api(`/patients/${patientId}/dental/teeth/${selectedFdi}/history`)
      .then((res) => setHistory(Array.isArray(res) ? res : []))
      .catch(() => {});
  }, [patientId, selectedFdi]);

  const handleAdminVoid = async () => {
    if (!voidTarget || voidReason.trim().length < 3) return;
    const id = voidTarget._id;
    setVoidTarget(null);
    try {
      await api(`/dental-entries/${id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      setVoidReason('');
      await loadChart();
      if (selectedFdi) {
        const res = await api(`/patients/${patientId}/dental/teeth/${selectedFdi}/history`);
        setHistory(Array.isArray(res) ? res : []);
      }
    } catch (e) {
      setError(e.message);
    }
  };

  if (loading) return <p>جارٍ تحميل سجل الأسنان...</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {error && <div className="alert alert-error">{error}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>عرض حالة الأسنان بتاريخ:</label>
          <input type="date" className="input" style={{ width: 'auto' }} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          {asOf && (
            <button type="button" onClick={() => setAsOf('')} className="btn btn-outline" style={{ fontSize: 12, padding: '4px 10px' }}>
              اليوم
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <a href={`/print/dental-record?patient=${patientId}`} target="_blank" rel="noreferrer" className="btn btn-outline" style={{ textDecoration: 'none', fontSize: 12 }}>
            طباعة سجل الأسنان
          </a>
        </div>
      </div>

      {asOf && (
        <div className="alert" style={{ background: '#eff6ff', border: '1px solid #93c5fd', color: '#1e40af', fontSize: 13 }}>
          عرض تاريخي لحالة الأسنان حتى نهاية يوم {asOf}
        </div>
      )}

      <DentalChart
        mode={chart.dentitionMode}
        teethStates={chart.teeth}
        plannedFdis={chart.plannedFdis || []}
        selectedFdi={selectedFdi}
        onSelect={(fdi) => setSelectedFdi(fdi)}
        readOnly
      />

      <div className="card">
        <h3 style={{ marginTop: 0, fontSize: 16 }}>خطة العلاج</h3>
        <TreatmentPlanPanel patientId={patientId} readOnly />
      </div>

      {selectedFdi && (
        <div className="card">
          <h3 style={{ marginTop: 0, fontSize: 16 }}>{toothLabelAr(selectedFdi)}</h3>
          {history.length === 0 ? (
            <p style={{ color: '#94a3b8', fontSize: 13 }}>لا توجد مدخلات مسجلة لهذا السن.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الإجراء</th>
                  <th>الشكوى</th>
                  <th>الجلسة</th>
                  <th>الطبيب</th>
                  {isAdminVoid && <th>إجراء</th>}
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h._id}>
                    <td>{new Date(h.createdAt).toLocaleDateString('ar-EG')}</td>
                    <td>{h.procedureName || 'شكوى'}</td>
                    <td>{h.complaint || '—'}</td>
                    <td>{h.sessionNo || 1}</td>
                    <td>{h.doctor?.name || '—'}</td>
                    {isAdminVoid && (
                      <td>
                        <button
                          type="button"
                          onClick={() => setVoidTarget(h)}
                          className="btn btn-outline"
                          style={{ color: '#dc2626', borderColor: '#fca5a5', padding: '3px 8px', fontSize: 12 }}
                        >
                          إلغاء
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {voidTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 400, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>إلغاء مدخل السن {voidTarget.fdi}</h3>
            <input
              type="text"
              className="input"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="سبب الإلغاء (3 أحرف على الأقل)"
              style={{ marginBottom: 12 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setVoidTarget(null)} className="btn btn-outline">تراجع</button>
              <button
                type="button"
                disabled={voidReason.trim().length < 3}
                onClick={handleAdminVoid}
                className="btn btn-primary"
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
              >
                تأكيد الإلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
