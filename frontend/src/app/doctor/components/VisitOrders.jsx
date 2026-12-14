'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, openPdf } from '../../../lib/api';

/**
 * Per-visit extras for the doctor: the
 * written medical report (converted to PDF and sent to reception for printing).
 */
export default function VisitOrders({ visit, canWriteReport }) {
  const [reports, setReports] = useState([]);
  const [showReport, setShowReport] = useState(false);
  const [repForm, setRepForm] = useState({ title: 'تقرير طبي', diagnosis: '', content: '', recommendations: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api(`/medical-reports?visitId=${visit._id}`).catch(() => []);
      setReports(r || []);
    } catch {}
  }, [visit._id]);

  useEffect(() => { load(); }, [load]);

  const flash = (m) => { setNotice(m); setTimeout(() => setNotice(''), 3000); };

  const submitReport = async (e) => {
    e.preventDefault(); setError('');
    try {
      await api('/medical-reports', { method: 'POST', body: JSON.stringify({ ...repForm, visitId: visit._id }) });
      setRepForm({ title: 'تقرير طبي', diagnosis: '', content: '', recommendations: '' });
      setShowReport(false); flash('تم إنشاء التقرير (PDF) وإرساله إلى الاستقبال للطباعة وحفظه في ملف المريض'); load();
    } catch (err) { setError(err.message); }
  };

  const viewPdf = (id) => openPdf(`/documents/${id}/file`).catch((e) => setError(e.message));

  return (
    <div style={{ marginBottom: 15 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="row-wrap" style={{ marginBottom: 8 }}>
        {canWriteReport && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowReport(!showReport)}>{showReport ? 'إخفاء التقرير' : '+ كتابة تقرير طبي'}</button>
        )}
      </div>

      {showReport && (
        <form onSubmit={submitReport} className="card" style={{ padding: 12 }}>
          <div className="form-group"><label>عنوان التقرير</label><input type="text" maxLength={120} value={repForm.title} onChange={(e) => setRepForm({ ...repForm, title: e.target.value })} /></div>
          <div className="form-group"><label>التشخيص *</label><textarea rows="2" required value={repForm.diagnosis} onChange={(e) => setRepForm({ ...repForm, diagnosis: e.target.value })} /></div>
          <div className="form-group"><label>نص التقرير *</label><textarea rows="6" required value={repForm.content} onChange={(e) => setRepForm({ ...repForm, content: e.target.value })} /></div>
          <div className="form-group"><label>التوصيات (اختياري)</label><textarea rows="2" value={repForm.recommendations} onChange={(e) => setRepForm({ ...repForm, recommendations: e.target.value })} /></div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>حفظ وإرسال للاستقبال (PDF)</button>
        </form>
      )}

      {reports.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <b>تقارير هذه الزيارة:</b>
          {reports.map((r) => (
            <div key={r._id} className="card row-wrap" style={{ margin: '8px 0', padding: 10, justifyContent: 'space-between' }}>
              <span>{r.title} — {new Date(r.createdAt).toLocaleString('ar-EG')}</span>
              {r.document && <button type="button" className="btn btn-outline btn-sm" onClick={() => viewPdf(r.document._id || r.document)}>عرض PDF</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
