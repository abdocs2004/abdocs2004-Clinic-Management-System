'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, apiMultipart, openPdf, requireRole } from '../../lib/api';
import { useLiveRefresh } from './useLiveRefresh';

const TABS = ['PAID', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const CONTRAST_TEXT = { NONE: 'بدون صبغة', WITH: 'بصبغة', WITHOUT: 'بدون صبغة', BOTH: 'بصبغة وبدونها' };

/**
 * Shared work desk for radiology and lab: start (paid items only) → complete with a
 * written result and/or a PDF that gets linked to the patient and the requesting doctor.
 */
export default function ResultsDesk({ role, basePath, event, title, itemField, itemExtra, inProgressText, startText, resultLabel }) {
  const STATUS_LABELS = {
    PAID: { color: '#17a2b8', text: 'مدفوع - جاهز للتنفيذ' },
    IN_PROGRESS: { color: '#fd7e14', text: inProgressText },
    COMPLETED: { color: '#28a745', text: 'مكتمل' },
    CANCELLED: { color: '#6c757d', text: 'ملغي' }
  };
  const [stats, setStats] = useState(null);
  const [status, setStatus] = useState('PAID');
  const [requests, setRequests] = useState([]);
  const [selected, setSelected] = useState(null);
  const [result, setResult] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const flash = (m) => { setNotice(m); setTimeout(() => setNotice(''), 2500); };
  const fail = (e) => setError(e.message);

  const loadStats = useCallback(() => api(`${basePath}/dashboard`).then(setStats).catch(fail), [basePath]);
  const loadRequests = useCallback(() => api(`${basePath}?status=${status}`).then(setRequests).catch(fail), [basePath, status]);
  const refresh = () => { loadStats(); loadRequests(); };

  useEffect(() => { if (requireRole(role)) loadStats(); }, [role, loadStats]);
  useEffect(() => { loadRequests(); }, [loadRequests]);
  useLiveRefresh([event], refresh);

  const act = async (id, action, msg) => {
    try { await api(`${basePath}/${id}/${action}`, { method: 'PATCH' }); refresh(); flash(msg); }
    catch (e) { fail(e); }
  };

  const complete = async (e) => {
    e.preventDefault();
    setError('');
    if (!result.trim() && !file) { setError('أدخل النتيجة كتابةً أو أرفق ملف PDF'); return; }
    if (file && file.type !== 'application/pdf') { setError('الملف المرفق يجب أن يكون PDF'); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      if (result.trim()) fd.append('result', result.trim());
      if (file) fd.append('file', file);
      await apiMultipart(`${basePath}/${selected._id}/complete`, fd, 'PATCH');
      setSelected(null); setResult(''); setFile(null);
      refresh(); flash('تم حفظ النتيجة وربطها بملف المريض والطبيب الطالب');
    } catch (e2) { fail(e2); }
    finally { setBusy(false); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>{title}</h1>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      {stats && (
        <div className="stat-grid">
          <div className="stat-card" style={{ borderTopColor: '#17a2b8' }}><div className="stat-value">{stats.paid}</div><div className="stat-label">مدفوع - جاهز للتنفيذ</div></div>
          <div className="stat-card" style={{ borderTopColor: '#fd7e14' }}><div className="stat-value">{stats.inProgress}</div><div className="stat-label">{inProgressText}</div></div>
          <div className="stat-card" style={{ borderTopColor: '#28a745' }}><div className="stat-value">{stats.completed}</div><div className="stat-label">مكتمل</div></div>
          <div className="stat-card" style={{ borderTopColor: '#dc3545' }}><div className="stat-value">{stats.urgent}</div><div className="stat-label">حالات عاجلة</div></div>
        </div>
      )}

      <div className="tabs">
        {TABS.map((t) => (
          <div key={t} className={`tab ${status === t ? 'active' : ''}`} onClick={() => setStatus(t)}>{STATUS_LABELS[t].text}</div>
        ))}
      </div>

      <div className="card">
        {requests.length === 0 ? <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد طلبات في هذه الحالة</p> : requests.map((r) => (
          <div key={r._id} className="card" style={{ margin: '10px 0', borderRight: `4px solid ${STATUS_LABELS[r.status].color}` }}>
            <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3>{r.patient?.fullName} {r.priority && <span className="badge badge-urgent">عاجل</span>}</h3>
                <p>الرقم الطبي: {r.patient?.serialNumber} | العمر: {r.patient?.age} سنة</p>
                <p>{r.doctor ? <>{r.specialty?.name} — د. {r.doctor.name}</> : <span className="badge">مريض خارجي — رقم الدور {r.visit?.queueNumber != null ? `${r.visit.visitType === 'LAB' ? 'LAB' : 'RAD'}-${String(r.visit.queueNumber).padStart(3, '0')}` : '—'}</span>}</p>
                <p>
                  {r.serviceCode && <span className="badge" style={{ marginInlineEnd: 6 }}>{r.serviceCode}</span>}
                  <b>{r.serviceName || r[itemField]}</b>{r.categoryName ? ` — ${r.categoryName}` : ''}
                  {itemExtra && r[itemExtra] ? ` — ${r[itemExtra]}` : ''}
                </p>
                {r.options && (r.options.views || r.options.contrast) && (
                  <p className="muted">
                    {r.options.views ? `الأوضاع: ${r.options.views}` : ''}
                    {r.options.views && r.options.contrast ? ' | ' : ''}
                    {r.options.contrast ? CONTRAST_TEXT[r.options.contrast] || r.options.contrast : ''}
                  </p>
                )}
                {r.paidAt && <p className="muted">تم الدفع: {new Date(r.paidAt).toLocaleString('ar-EG')}</p>}
                {r.reason && <p>السبب: {r.reason}</p>}
                {r.clinicalNotes && <p>ملاحظات: {r.clinicalNotes}</p>}
                {r.result && <p style={{ color: '#155724' }}>النتيجة: {r.result}</p>}
                {r.resultAttachment && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => openPdf(`/documents/${r.resultAttachment._id || r.resultAttachment}/file`).catch(fail)}>عرض ملف النتيجة PDF</button>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {r.status === 'PAID' && <button className="btn btn-primary btn-sm" onClick={() => act(r._id, 'start', startText.done)}>{startText.label}</button>}
                {r.status === 'IN_PROGRESS' && <button className="btn btn-success btn-sm" onClick={() => { setSelected(r); setResult(''); setFile(null); setError(''); }}>إضافة النتيجة</button>}
              </div>
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 500, width: '100%' }}>
            <h2>النتيجة: {selected.patient?.fullName}</h2>
            <p style={{ marginBottom: 10 }}>{selected.serviceName || selected[itemField]}{itemExtra && selected[itemExtra] ? ` — ${selected[itemExtra]}` : ''} — {selected.doctor?.name ? `د. ${selected.doctor.name}` : 'مريض خارجي'}</p>
            {error && <div className="alert alert-error">{error}</div>}
            <form onSubmit={complete}>
              <div className="form-group"><label>{resultLabel} (اختياري إذا أرفقت ملفًا)</label><textarea rows="4" value={result} onChange={(e) => setResult(e.target.value)} /></div>
              <div className="form-group">
                <label>ملف النتيجة (PDF)</label>
                <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                <div className="muted">يُحفظ الملف في ملف المريض ويصل للطبيب الطالب وللاستقبال للطباعة.</div>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-success" style={{ flex: 1 }} disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ النتيجة وإنهاء'}</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setSelected(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
