'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, apiPaginated, recallVisit, postponeVisit, reassignVisit, requireRole } from '../../lib/api';
import { useLiveRefresh } from '../components/useLiveRefresh';
import MyDrawerBar from './components/billing/MyDrawerBar';
import InvoiceModal from './components/billing/InvoiceModal';

const BILLING_BADGES = {
  NONE: { text: 'غير مفوتر', bg: '#f1f5f9', color: '#475569' },
  UNPAID: { text: 'غير مدفوع', bg: '#fee2e2', color: '#991b1b' },
  PARTIAL: { text: 'مدفوع جزئيًا', bg: '#fef3c7', color: '#92400e' },
  PAID: { text: 'مدفوع', bg: '#dcfce7', color: '#166534' },
};
import PatientFormModal from './components/PatientFormModal';
import DuplicatePatientModal from './components/DuplicatePatientModal';
import PatientDetailsModal from './components/PatientDetailsModal';
import ReassignModal from './components/ReassignModal';
import RegisterVisitModal from './components/RegisterVisitModal';
import DocumentsInbox from '../components/DocumentsInbox';
import PendingServicePayments from './components/PendingServicePayments';

const STATUS_LABELS = {
  WAITING: { color: '#ffc107', text: 'في الانتظار' },
  CALLED: { color: '#fd7e14', text: 'تم النداء' },
  IN_CONSULTATION: { color: '#17a2b8', text: 'مع الدكتور' },
  DOCTOR_COMPLETED: { color: '#6f42c1', text: 'انتهى الكشف' },
  PHARMACY_PENDING: { color: '#6f42c1', text: 'بانتظار الصيدلية' },
  PHARMACY_COMPLETED: { color: '#20c997', text: 'تم الصرف جزئياً' },
  COMPLETED: { color: '#28a745', text: 'مكتمل' },
  CANCELLED: { color: '#6c757d', text: 'ملغي' }
};

const WALK_IN_LABEL = { LAB: 'تحاليل', RADIOLOGY: 'أشعة' };

export default function ReceptionPage() {
  const [tab, setTab] = useState('patients');
  const [stats, setStats] = useState(null);
  const [specialties, setSpecialties] = useState([]);
  const [patients, setPatients] = useState([]);
  const [patientsMeta, setPatientsMeta] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [patientPage, setPatientPage] = useState(1);
  const [activeFilter, setActiveFilter] = useState('true');
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [duplicateState, setDuplicateState] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [queueList, setQueueList] = useState([]);
  const [queueSpecialty, setQueueSpecialty] = useState('');
  const [todayVisits, setTodayVisits] = useState([]);
  const [historyPatient, setHistoryPatient] = useState(null);
  const [editingPatient, setEditingPatient] = useState(null);
  const [visitModalPatient, setVisitModalPatient] = useState(null);
  const [reassignTarget, setReassignTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [billingMap, setBillingMap] = useState({});
  const [invoiceVisit, setInvoiceVisit] = useState(null);
  const [invoiceId, setInvoiceId] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);

  const loadBillingStatus = useCallback((visits) => {
    const ids = (visits || []).map((v) => v._id).filter(Boolean).slice(0, 100);
    if (ids.length === 0) return;
    api(`/billing/visit-status?ids=${ids.join(',')}`).then((m) => setBillingMap(m || {})).catch(() => {});
  }, []);

  useEffect(() => { if (requireRole('RECEPTIONIST')) refreshAll(); }, []);
  useEffect(() => { loadQueue(); }, [queueSpecialty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadBillingStatus(todayVisits); }, [todayVisits, loadBillingStatus]);
  useLiveRefresh(['queue.changed', 'billing.changed'], () => { loadQueue(); loadToday(); loadStats(); loadBillingStatus(todayVisits); });

  const flash = (message) => { setNotice(message); setTimeout(() => setNotice(''), 2500); };
  const fail = (exception) => setError(exception.message);

  const loadStats = useCallback(() => api('/visits/dashboard').then(setStats).catch(fail), []);
  const loadSpecialties = useCallback(() => api('/specialties').then(setSpecialties).catch(fail), []);
  const loadPatients = useCallback((q = searchTerm, page = patientPage, active = activeFilter) =>
    apiPaginated(`/patients?q=${encodeURIComponent(q)}&page=${page}&limit=20&active=${active}`)
      .then(({ data, meta }) => {
        setPatients(data);
        if (meta) setPatientsMeta(meta);
      })
      .catch(fail), [searchTerm, patientPage, activeFilter]);
  const loadQueue = useCallback(() => api(`/visits/queue${queueSpecialty ? `?specialty=${queueSpecialty}` : ''}`).then(setQueueList).catch(fail), [queueSpecialty]);
  const loadToday = useCallback(() => api('/visits/today').then(setTodayVisits).catch(fail), []);

  const refreshAll = () => { loadStats(); loadSpecialties(); loadPatients(''); loadQueue(); loadToday(); };

  const submitCreatePatient = async (payload) => {
    setError('');
    try {
      await api('/patients', { method: 'POST', body: JSON.stringify(payload) });
      setShowCreateModal(false);
      setDuplicateState(null);
      await loadPatients('', 1, activeFilter);
      flash('تم إضافة المريض بنجاح');
    } catch (exception) {
      if (exception.code === 'DUPLICATE_PHONE' && Array.isArray(exception.details)) {
        setDuplicateState({ matches: exception.details, pendingPayload: payload, mode: 'create' });
      } else {
        fail(exception);
      }
    }
  };

  const submitEditPatient = async (payload) => {
    setError('');
    try {
      await api(`/patients/${editingPatient.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      setEditingPatient(null);
      setDuplicateState(null);
      await loadPatients();
      flash('تم تحديث بيانات المريض');
    } catch (exception) {
      if (exception.code === 'DUPLICATE_PHONE' && Array.isArray(exception.details)) {
        setDuplicateState({ matches: exception.details, pendingPayload: payload, mode: 'edit', targetId: editingPatient.id });
      } else {
        fail(exception);
      }
    }
  };

  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    try {
      await api(`/patients/${deactivateTarget.id}`, { method: 'DELETE' });
      setDeactivateTarget(null);
      setHistoryPatient(null);
      await loadPatients();
      flash('تم إلغاء تفعيل المريض');
    } catch (exception) { fail(exception); }
  };

  // تسجيل المريض كقريب للموظف الحالي (بنسبة الخصم التي حددها المدير للموظف)
  const markRelative = async (patient) => {
    if (!window.confirm(`تسجيل «${patient.fullName}» كقريب لك للاستفادة من خصم أقارب الموظفين؟ سيُسجَّل ذلك باسمك.`)) return;
    const relationship = window.prompt('صلة القرابة (اختياري): مثال أخ، أب، زوجة') || '';
    try {
      await api(`/patients/${patient.id}/staff-relative`, { method: 'POST', body: JSON.stringify({ relationship }) });
      await loadPatients();
      flash('تم تسجيل المريض كقريب موظف');
    } catch (exception) { fail(exception); }
  };

  const reactivate = async (patientId) => {
    try {
      await api(`/patients/${patientId}/reactivate`, { method: 'POST' });
      setDuplicateState(null);
      setHistoryPatient(null);
      await loadPatients();
      flash('تم إعادة تفعيل المريض');
    } catch (exception) { fail(exception); }
  };

  const openHistory = async (patient) => {
    try { setHistoryPatient(await api(`/patients/${patient.id}/history`)); }
    catch (exception) { fail(exception); }
  };

  const openVisitModal = (patient) => setVisitModalPatient(patient);

  const onVisitRegistered = () => {
    refreshAll();
    setTab('queue');
    flash('تم تسجيل المريض ودفع الرسوم وإضافته لقائمة الانتظار');
  };

  const callNext = async (visitId) => {
    try { await api(`/visits/${visitId}/call`, { method: 'POST' }); await loadQueue(); await loadStats(); flash('تم نداء المريض'); }
    catch (exception) { fail(exception); }
  };

  const handleRecall = async (visitId) => {
    try { await recallVisit(visitId); await loadQueue(); flash('تمت إعادة نداء المريض'); }
    catch (exception) { fail(exception); }
  };

  const handlePostpone = async (visitId) => {
    try { await postponeVisit(visitId); await loadQueue(); flash('تم تأجيل الزيارة'); }
    catch (exception) { fail(exception); }
  };

  const handleReassign = async (doctorId) => {
    try {
      await reassignVisit(reassignTarget._id, doctorId);
      setReassignTarget(null);
      await loadQueue();
      flash('تم تحويل الزيارة بنجاح');
    } catch (exception) { fail(exception); }
  };

  const toggleUrgent = async (visit) => {
    try { await api(`/visits/${visit._id}/urgent`, { method: 'PATCH', body: JSON.stringify({ priority: !visit.priority }) }); await loadQueue(); }
    catch (exception) { fail(exception); }
  };

  const submitCancelVisit = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;
    try {
      await api(`/visits/${cancelTarget._id}/cancel`, { method: 'PATCH', body: JSON.stringify({ reason: cancelReason }) });
      setCancelTarget(null);
      setCancelReason('');
      await loadQueue(); await loadToday(); await loadStats();
      flash('تم إلغاء الزيارة');
    } catch (exception) { fail(exception); }
  };

  return (
    <div className="container">
      <MyDrawerBar />
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>لوحة تحكم الاستقبال</h1>
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      {stats && (
        <div className="stat-grid">
          <div className="stat-card"><div className="stat-value">{stats.totalToday}</div><div className="stat-label">إجمالي مرضى اليوم</div></div>
          <div className="stat-card" style={{ borderTopColor: '#ffc107' }}><div className="stat-value">{stats.waiting + stats.called}</div><div className="stat-label">في الانتظار</div></div>
          <div className="stat-card" style={{ borderTopColor: '#17a2b8' }}><div className="stat-value">{stats.currentPatients}</div><div className="stat-label">مع الدكتور الآن</div></div>
          <div className="stat-card" style={{ borderTopColor: '#dc3545' }}><div className="stat-value">{stats.urgent}</div><div className="stat-label">حالات عاجلة</div></div>
          <div className="stat-card" style={{ borderTopColor: '#28a745' }}><div className="stat-value">{stats.completed}</div><div className="stat-label">تم الانتهاء منهم</div></div>
        </div>
      )}

      <div className="tabs">
        <div className={`tab ${tab === 'patients' ? 'active' : ''}`} onClick={() => setTab('patients')}>المرضى</div>
        <div className={`tab ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>قائمة الانتظار ({queueList.length})</div>
        <div className={`tab ${tab === 'today' ? 'active' : ''}`} onClick={() => setTab('today')}>زيارات اليوم</div>
        <div className={`tab ${tab === 'services' ? 'active' : ''}`} onClick={() => setTab('services')}>طلبات الخدمات{pendingCount ? ` (${pendingCount})` : ''}</div>
        <div className={`tab ${tab === 'print' ? 'active' : ''}`} onClick={() => setTab('print')}>طباعة المستندات</div>
      </div>

      {tab === 'patients' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2>قائمة المرضى</h2>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select value={activeFilter} onChange={(e) => { setActiveFilter(e.target.value); setPatientPage(1); loadPatients(searchTerm, 1, e.target.value); }}>
                <option value="true">نشط</option>
                <option value="false">معطّل</option>
                <option value="all">الكل</option>
              </select>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowCreateModal(true)}>تسجيل مريض جديد</button>
            </div>
          </div>
            <div className="form-group" style={{ marginTop: 15 }}>
              <input type="text" placeholder="بحث بالاسم أو رقم الملف أو الهاتف" value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setPatientPage(1); loadPatients(e.target.value, 1, activeFilter); }} />
            </div>
            <div style={{ maxHeight: 520, overflowY: 'auto' }}>
              {patients.length === 0 ? <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد بيانات مرضى</p> : patients.map((patient) => (
                <div key={patient.id} className="card" style={{ margin: '10px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <h3>{patient.fullName} {patient.discount && <span className="badge badge-vip" title={patient.discount.label}>★ خصم {patient.discount.percent}% — {patient.discount.label}</span>} {!patient.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطّل</span>}</h3>
                      <p>العمر: {patient.age} | الهاتف: {patient.phone}</p>
                      <p>الرقم الطبي: {patient.serialNumber}</p>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {patient.active && <button className="btn btn-warning btn-sm" onClick={() => openVisitModal(patient)}>تسجيل زيارة</button>}
                      <button className="btn btn-secondary btn-sm" onClick={() => setEditingPatient(patient)}>تعديل</button>
                      {patient.active && !patient.staffRelative && <button className="btn btn-secondary btn-sm" onClick={() => markRelative(patient)}>قريب لي (موظف)</button>}
                      <button className="btn btn-secondary btn-sm" onClick={() => openHistory(patient)}>السجل الطبي</button>
                      {patient.active ? (
                        <button className="btn btn-danger btn-sm" onClick={() => setDeactivateTarget(patient)}>إلغاء التفعيل</button>
                      ) : (
                        <button className="btn btn-success btn-sm" onClick={() => reactivate(patient.id)}>إعادة تفعيل</button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTop: '1px solid #eee' }}>
              <span style={{ fontSize: 13, color: '#666' }}>الإجمالي: {patientsMeta.total} | صفحة {patientsMeta.page} من {patientsMeta.pages}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-secondary btn-sm" disabled={patientsMeta.page <= 1}
                  onClick={() => { const next = patientsMeta.page - 1; setPatientPage(next); loadPatients(searchTerm, next, activeFilter); }}>السابق</button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={patientsMeta.page >= patientsMeta.pages}
                  onClick={() => { const next = patientsMeta.page + 1; setPatientPage(next); loadPatients(searchTerm, next, activeFilter); }}>التالي</button>
              </div>
          </div>
        </div>
      )}

      {tab === 'queue' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2>قائمة الانتظار الحالية</h2>
            <select value={queueSpecialty} onChange={(e) => setQueueSpecialty(e.target.value)} style={{ maxWidth: 260 }}>
              <option value="">كل التخصصات</option>
              {specialties.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          {queueList.length === 0 ? <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا يوجد مرضى في قائمة الانتظار</p> : queueList.map((visit) => {
            const status = STATUS_LABELS[visit.status] || {};
            const walkIn = WALK_IN_LABEL[visit.visitType];
            return (
              <div key={visit._id} className="card" style={{ margin: '10px 0', borderRight: `4px solid ${status.color}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h3>{visit.queueCode || `#${visit.queueNumber}`} — {visit.patient?.fullName} {visit.priority && <span className="badge badge-urgent">عاجل</span>}</h3>
                    <p>{walkIn ? `${walkIn} — مريض خارجي (بدون طبيب)` : <>{visit.specialty?.name} — د. {visit.doctor?.name}</>}{!walkIn && (visit.calledRoomName || visit.doctor?.room?.name) ? ` (${visit.calledRoomName || visit.doctor?.room?.name})` : ''}</p>
                    <p>الحالة: <span style={{ color: status.color, fontWeight: 'bold' }}>{walkIn ? 'مدفوع — بانتظار التنفيذ' : status.text}</span> | انتظار: {visit.waitingMinutes} دقيقة{visit.callCount > 0 ? ` | نداءات: ${visit.callCount}` : ''}</p>
                    {visit.receptionistNotes && <p>ملاحظات: {visit.receptionistNotes}</p>}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {!walkIn && visit.status === 'WAITING' && <button className="btn btn-primary btn-sm" onClick={() => callNext(visit._id)}>نداء المريض</button>}
                    {!walkIn && visit.status === 'CALLED' && <button className="btn btn-primary btn-sm" onClick={() => handleRecall(visit._id)}>إعادة نداء ({visit.callCount || 1})</button>}
                    {!walkIn && ['WAITING', 'CALLED'].includes(visit.status) && <button className="btn btn-secondary btn-sm" onClick={() => handlePostpone(visit._id)}>تأجيل</button>}
                    {!walkIn && ['WAITING', 'CALLED'].includes(visit.status) && <button className="btn btn-secondary btn-sm" onClick={() => setReassignTarget(visit)}>تحويل</button>}
                    {!walkIn && ['WAITING', 'CALLED'].includes(visit.status) && <button className="btn btn-warning btn-sm" onClick={() => toggleUrgent(visit)}>{visit.priority ? 'إلغاء العاجل' : 'تعليم كعاجل'}</button>}
                    {!walkIn && ['WAITING', 'CALLED'].includes(visit.status) && (
                      <button className="btn btn-danger btn-sm" onClick={() => {
                        setCancelTarget(visit);
                        setCancelReason((visit.callCount || 0) >= 3 ? 'عدم الحضور بعد النداء 3 مرات' : '');
                      }}>
                        {(visit.callCount || 0) >= 3 ? 'إلغاء لعدم الحضور' : 'إلغاء'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'print' && <DocumentsInbox />}
      {tab === 'services' && <PendingServicePayments onCount={setPendingCount} onOpenInvoice={(order, id) => { setInvoiceId(id); setInvoiceVisit({ _id: order.visit?._id || order.visit, patient: order.patient }); }} />}

      {tab === 'today' && (
        <div className="card">
          <h2>كل زيارات اليوم</h2>
          {todayVisits.length === 0 ? <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد زيارات اليوم</p> : todayVisits.map((visit) => {
            const status = STATUS_LABELS[visit.status] || {};
            const bInfo = BILLING_BADGES[billingMap[visit._id]?.state || 'NONE'];
            return (
              <div key={visit._id} className="card" style={{ margin: '10px 0', borderRight: `4px solid ${status.color}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <h3 style={{ margin: 0 }}>{visit.queueCode || `#${visit.queueNumber}`} — {visit.patient?.fullName}</h3>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span className="badge" style={{ background: bInfo.bg, color: bInfo.color }}>{bInfo.text}</span>
                    {visit.status !== 'CANCELLED' && (
                      <button type="button" onClick={() => { setInvoiceId(WALK_IN_LABEL[visit.visitType] ? visit.invoice : null); setInvoiceVisit(visit); }} className="btn btn-outline" style={{ padding: '3px 10px', fontSize: 12 }}>
                        الفاتورة
                      </button>
                    )}
                  </div>
                </div>
                <p>{WALK_IN_LABEL[visit.visitType] ? `${WALK_IN_LABEL[visit.visitType]} — مريض خارجي` : visit.specialty?.name}{visit.doctor?.name ? ` — د. ${visit.doctor.name}` : ''}</p>
                <p>الحالة: <span style={{ color: status.color, fontWeight: 'bold' }}>{status.text}</span></p>
              </div>
            );
          })}
        </div>
      )}

      {visitModalPatient && (
        <RegisterVisitModal
          patient={visitModalPatient}
          specialties={specialties}
          onClose={() => setVisitModalPatient(null)}
          onDone={onVisitRegistered}
        />
      )}

      {reassignTarget && (
        <ReassignModal
          visit={reassignTarget}
          onConfirm={handleReassign}
          onClose={() => setReassignTarget(null)}
        />
      )}

      {cancelTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <h2>إلغاء الزيارة</h2>
            <p style={{ margin: '8px 0', color: '#555' }}>المريض: {cancelTarget.patient?.fullName}</p>
            <form onSubmit={submitCancelVisit}>
              <div className="form-group">
                <label>سبب الإلغاء (اختياري)</label>
                <input type="text" maxLength={300} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-danger" style={{ flex: 1 }}>تأكيد الإلغاء</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setCancelTarget(null)}>تراجع</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCreateModal && (
        <PatientFormModal
          onSubmit={submitCreatePatient}
          onClose={() => setShowCreateModal(false)}
        />
      )}

      {editingPatient && (
        <PatientFormModal
          initialPatient={editingPatient}
          onSubmit={submitEditPatient}
          onClose={() => setEditingPatient(null)}
        />
      )}

      {duplicateState && (
        <DuplicatePatientModal
          matches={duplicateState.matches}
          onOpenPatient={(id) => { setDuplicateState(null); openHistory({ id }); }}
          onReactivate={reactivate}
          onConfirmNew={() => {
            const payload = { ...duplicateState.pendingPayload, confirmDuplicate: true };
            if (duplicateState.mode === 'create') submitCreatePatient(payload);
            else submitEditPatient(payload);
          }}
          onClose={() => setDuplicateState(null)}
        />
      )}

      {deactivateTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 400, width: '100%' }}>
            <h2>تأكيد إلغاء التفعيل</h2>
            <p style={{ margin: '10px 0 16px' }}>هل أنت متأكد من إلغاء تفعيل المريض: <b>{deactivateTarget.fullName}</b>؟</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-danger" style={{ flex: 1 }} onClick={confirmDeactivate}>نعم، إلغاء التفعيل</button>
              <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setDeactivateTarget(null)}>تراجع</button>
            </div>
          </div>
        </div>
      )}

      {historyPatient && (
        <PatientDetailsModal
          data={historyPatient}
          statusLabels={STATUS_LABELS}
          onEdit={(p) => { setHistoryPatient(null); setEditingPatient(p); }}
          onDeactivate={(p) => setDeactivateTarget(p)}
          onReactivate={reactivate}
          onClose={() => setHistoryPatient(null)}
        />
      )}

      {invoiceVisit && (
        <InvoiceModal
          visit={invoiceVisit}
          invoiceId={invoiceId}
          onClose={() => { setInvoiceVisit(null); setInvoiceId(null); }}
          onChanged={() => loadBillingStatus(todayVisits)}
        />
      )}
    </div>
  );
}

