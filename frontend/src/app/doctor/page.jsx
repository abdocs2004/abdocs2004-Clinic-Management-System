'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { api, callNextPatient, recallVisit, postponeVisit, getConsultationDraft, requireRole, openPdf } from '../../lib/api';
import AllergyAlert from '../components/patient-file/AllergyAlert';
import PatientFile from '../components/patient-file/PatientFile';
import { useConsultationDraft } from './components/useConsultationDraft';
import { useLiveRefresh } from '../components/useLiveRefresh';
import DentalWorkspace from './components/dental/DentalWorkspace';
import VisitOrders from './components/VisitOrders';
import MedicalOrderPanel from './components/MedicalOrderPanel';

const emptyMedication = () => ({ medication: '', dosage: '', frequency: '', duration: '', quantity: '', instructions: '' });

export default function DoctorPage() {
  const [queueList, setQueueList] = useState([]);
  const [selected, setSelected] = useState(null); // { visit, history, prescription }
  const [patientClinical, setPatientClinical] = useState(null);
  const flushOrders = useRef(null);
  const registerFlush = useCallback((fn) => { flushOrders.current = fn; }, []);
  const [form, setForm] = useState({ diagnosis: '', treatment: '', medicalNotes: '', nextVisitDate: '', medications: [emptyMedication()], noMedicationNeeded: false });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const flash = (message) => { setNotice(message); setTimeout(() => setNotice(''), 2500); };
  const fail = (exception) => setError(exception.message);

  const { statusLabel: draftStatus, clearStatus: clearDraftStatus } = useConsultationDraft(
    selected?.visit?._id,
    selected?.visit?.status === 'IN_CONSULTATION',
    form
  );

  const restoreDraftIfAny = useCallback(async (visit) => {
    if (visit?.status !== 'IN_CONSULTATION') return;
    try {
      const res = await getConsultationDraft(visit._id);
      if (res?.draft) {
        setForm({
          diagnosis: res.draft.diagnosis || '',
          treatment: res.draft.treatment || '',
          medicalNotes: res.draft.medicalNotes || '',
          nextVisitDate: res.draft.nextVisitDate ? String(res.draft.nextVisitDate).slice(0, 10) : '',
          medications: res.draft.medications?.length ? res.draft.medications : [emptyMedication()],
          noMedicationNeeded: Boolean(res.draft.noMedicationNeeded)
        });
      }
    } catch { /* ignore */ }
  }, []);

  const loadQueue = useCallback(async (autoOpenInConsultation = false) => {
    try {
      const list = await api('/visits/queue');
      const sorted = [...list].sort((a, b) => (a.status === 'IN_CONSULTATION' ? -1 : b.status === 'IN_CONSULTATION' ? 1 : 0));
      setQueueList(sorted);
      if (autoOpenInConsultation) {
        const active = sorted.find((v) => v.status === 'IN_CONSULTATION');
        if (active) {
          const details = await api(`/visits/${active._id}`);
          setSelected(details);
          setForm({ diagnosis: '', treatment: '', medicalNotes: '', nextVisitDate: '', medications: [emptyMedication()], noMedicationNeeded: false });
          await restoreDraftIfAny(details.visit);
          api(`/patients/${details.visit.patient?._id}`).then(setPatientClinical).catch(() => {});
        }
      }
    } catch (exception) {
      fail(exception);
    }
  }, [restoreDraftIfAny]);

  useEffect(() => { if (requireRole('DOCTOR')) loadQueue(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLiveRefresh(['queue.changed'], () => loadQueue(false));

  const openPatient = async (visit) => {
    setError('');
    try {
      const details = await api(`/visits/${visit._id}`);
      setSelected(details);
      setForm({ diagnosis: '', treatment: '', medicalNotes: '', nextVisitDate: '', medications: [emptyMedication()], noMedicationNeeded: false });
      await restoreDraftIfAny(details.visit);
      api(`/patients/${details.visit.patient?._id}`).then(setPatientClinical).catch(() => {});
    } catch (exception) { fail(exception); }
  };

  const handleCallNext = async () => {
    setError('');
    try {
      const visit = await callNextPatient();
      await loadQueue();
      await openPatient(visit);
      flash('تم نداء المريض التالي');
    } catch (exception) {
      if (exception.code === 'ALREADY_CALLED' && exception.details) {
        await openPatient(exception.details);
      }
      fail(exception);
    }
  };

  const handleRecall = async (visitId) => {
    try { await recallVisit(visitId); await loadQueue(); flash('تمت إعادة النداء'); }
    catch (exception) { fail(exception); }
  };

  const handlePostpone = async (visitId) => {
    try { await postponeVisit(visitId); setSelected(null); await loadQueue(); flash('تم تأجيل الزيارة'); }
    catch (exception) { fail(exception); }
  };

  const startConsultation = async () => {
    try {
      const visit = await api(`/visits/${selected.visit._id}/start`, { method: 'POST' });
      setSelected({ ...selected, visit });
      await loadQueue();
    } catch (exception) { fail(exception); }
  };

  const updateMedication = (index, field, value) => {
    const medications = [...form.medications];
    medications[index] = { ...medications[index], [field]: value };
    setForm({ ...form, medications });
  };

  const addMedicationRow = () => setForm({ ...form, medications: [...form.medications, emptyMedication()] });
  const removeMedicationRow = (index) => setForm({ ...form, medications: form.medications.filter((_, i) => i !== index) });

  const submitConsultation = async () => {
    if (!selected || selected.visit.status !== 'IN_CONSULTATION') return;
    setError('');
    try {
      const items = form.noMedicationNeeded ? [] : form.medications
        .filter((m) => m.medication.trim())
        .map((m) => ({ medication: m.medication, dosage: m.dosage, frequency: m.frequency, duration: m.duration, quantity: m.quantity || undefined, instructions: m.instructions || undefined }));

      if (!form.noMedicationNeeded && items.length === 0) throw new Error('أضف دواءً واحداً على الأقل أو اختر "لا يوجد دواء مطلوب"');
      if (items.some((item) => !item.dosage || !item.frequency || !item.duration)) throw new Error('يرجى إدخال الجرعة والتكرار والمدة لكل دواء');

      if (flushOrders.current) await flushOrders.current();
      const done = await api(`/visits/${selected.visit._id}/consultation`, {
        method: 'PATCH',
        body: JSON.stringify({ diagnosis: form.diagnosis, treatment: form.treatment, medicalNotes: form.medicalNotes, nextVisitDate: form.nextVisitDate || undefined, items })
      });
      setSelected(null);
      clearDraftStatus();
      await loadQueue();
      flash(done?.ordersWarning || (items.length ? 'تم إرسال الروشتة إلى الصيدلية بنجاح' : 'تم إنهاء الكشف بدون روشتة') + (done?.medicalOrderId ? ' — وتم إرسال طلبات الخدمات الطبية للاستقبال' : ''));
    } catch (exception) { fail(exception); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>لوحة تحكم الدكتور</h1>
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 20 }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <h2>قائمة الانتظار ({queueList.length})</h2>
            <button type="button" className="btn btn-primary" onClick={handleCallNext}>نداء التالي</button>
          </div>
          <div style={{ marginTop: 20, maxHeight: 640, overflowY: 'auto' }}>
            {queueList.length === 0 ? <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد مرضى في انتظار الكشف</p> : queueList.map((visit) => (
              <div key={visit._id} className="card"
                style={{ borderRight: `4px solid ${visit.status === 'IN_CONSULTATION' ? '#17a2b8' : visit.priority ? '#dc3545' : '#ffc107'}`, margin: '10px 0', cursor: 'pointer', backgroundColor: selected?.visit._id === visit._id ? '#f8f9fa' : 'white' }}
                onClick={() => openPatient(visit)}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3>{visit.queueCode || `#${visit.queueNumber}`} {visit.patient?.fullName} {visit.priority && <span className="badge badge-urgent">عاجل</span>} {visit.receptionistNotes && <span className="badge" style={{ background: '#fff3cd', color: '#664d03' }} title="ملاحظة من الاستقبال">📝 ملاحظة</span>}</h3>
                  {visit.status === 'IN_CONSULTATION' && <span className="badge" style={{ background: '#d1ecf1', color: '#0c5460' }}>قيد الكشف</span>}
                </div>
                <p>العمر: {visit.patient?.age} سنة | الهاتف: {visit.patient?.phone}{(visit.calledRoomName || visit.doctor?.room?.name) ? ` | الغرفة: ${visit.calledRoomName || visit.doctor?.room?.name}` : ''}</p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 6, flexWrap: 'wrap' }}>
                  <p style={{ color: visit.status === 'IN_CONSULTATION' ? '#17a2b8' : visit.status === 'CALLED' ? '#fd7e14' : '#ffc107', fontWeight: 'bold' }}>
                    {visit.status === 'IN_CONSULTATION' ? 'قيد الكشف' : visit.status === 'CALLED' ? `تم نداؤه (${visit.callCount || 1})` : 'في الانتظار'}
                  </p>
                  {visit.status === 'IN_CONSULTATION' && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={(e) => { e.stopPropagation(); openPatient(visit); }}>استئناف الكشف</button>
                  )}
                  {visit.status === 'CALLED' && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={(e) => { e.stopPropagation(); handleRecall(visit._id); }}>إعادة نداء</button>
                      <button type="button" className="btn btn-warning btn-sm" onClick={(e) => { e.stopPropagation(); handlePostpone(visit._id); }}>تأجيل</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>الكشف الطبي والروشتة</h2>
            {draftStatus && <span style={{ fontSize: 12, color: '#666' }}>{draftStatus}</span>}
          </div>
          {!selected ? (
            <p style={{ textAlign: 'center', color: '#666', padding: '40px 20px' }}>اختر مريضاً من القائمة لعرض بياناته</p>
          ) : (
            <div style={{ marginTop: 15 }}>
              {selected.visit.receptionistNotes && (
                <div role="alert" style={{ background: '#fff3cd', border: '2px solid #ffca2c', color: '#664d03', borderRadius: 8, padding: '10px 14px', marginBottom: 12, fontWeight: 600, whiteSpace: 'pre-wrap' }}>
                  📝 ملاحظة من الاستقبال: {selected.visit.receptionistNotes}
                </div>
              )}
              <AllergyAlert allergies={patientClinical?.allergies} />
              <div style={{ backgroundColor: '#e7f3ff', padding: 15, borderRadius: 5, marginBottom: 15 }}>
                <h3>{selected.visit.patient?.fullName}</h3>
                <p>العمر: {selected.visit.patient?.age} سنة | الهاتف: {selected.visit.patient?.phone}</p>
                <p>التخصص: {selected.visit.specialty?.name}</p>
              </div>

              <details style={{ marginBottom: 15 }}>
                <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>ملف المريض</summary>
                <PatientFile patientId={selected.visit.patient?._id} />
              </details>

              {selected.history?.length > 0 && (
                <details style={{ marginBottom: 15 }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>الزيارات السابقة ({selected.history.length})</summary>
                  <div style={{ marginTop: 10 }}>
                    {selected.history.map((visit) => (
                      <div key={visit._id} style={{ padding: 8, borderBottom: '1px solid #eee' }}>
                        <p>{new Date(visit.visitDate).toLocaleDateString('ar-EG')} — {visit.specialty?.name} — {visit.status} {visit.doctor?.name ? `— د. ${visit.doctor.name}` : ''}</p>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {selected.visit.status !== 'IN_CONSULTATION' ? (
                <button className="btn btn-primary" style={{ width: '100%' }} onClick={startConsultation}>بدء الكشف</button>
              ) : (
                <>
                  {selected.visit.specialty?.uiProfile === 'DENTAL' && (
                    <>
                      <DentalWorkspace
                        visit={selected.visit}
                        onFillSummary={({ diagnosis, treatment }) =>
                          setForm((f) => ({
                            ...f,
                            diagnosis: diagnosis || f.diagnosis,
                            treatment: treatment || f.treatment,
                          }))
                        }
                      />
                      <h3 style={{ margin: '12px 0 8px 0', fontSize: 16 }}>ملخص الكشف والروشتة</h3>
                    </>
                  )}
                  <div className="form-group"><label>التشخيص *</label><textarea rows="3" value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} placeholder="أدخل التشخيص هنا..." required /></div>
                  <div className="form-group"><label>العلاج / الإجراء</label><textarea rows="2" value={form.treatment} onChange={(e) => setForm({ ...form, treatment: e.target.value })} /></div>
                  <div className="form-group"><label>ملاحظات إضافية</label><textarea rows="2" value={form.medicalNotes} onChange={(e) => setForm({ ...form, medicalNotes: e.target.value })} /></div>
                  <div className="form-group"><label>موعد الزيارة القادمة (اختياري)</label><input type="date" value={form.nextVisitDate} onChange={(e) => setForm({ ...form, nextVisitDate: e.target.value })} /></div>

                  <MedicalOrderPanel key={`m-${selected.visit._id}`} visit={selected.visit} editable registerFlush={registerFlush} />
                  <VisitOrders key={`o-${selected.visit._id}`} visit={selected.visit} canWriteReport />

                  <div className="form-group">
                    <label><input type="checkbox" checked={form.noMedicationNeeded} onChange={(e) => setForm({ ...form, noMedicationNeeded: e.target.checked })} /> لا يوجد دواء مطلوب</label>
                  </div>

                  {!form.noMedicationNeeded && (
                    <div className="form-group">
                      <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>الأدوية</span>
                        <button type="button" className="btn btn-primary btn-sm" onClick={addMedicationRow}>+ إضافة دواء</button>
                      </label>
                      {form.medications.map((med, index) => (
                        <div key={index} className="card" style={{ margin: '8px 0', padding: 12 }}>
                          <input type="text" placeholder="اسم الدواء" value={med.medication} onChange={(e) => updateMedication(index, 'medication', e.target.value)} style={{ marginBottom: 6 }} />
                          <div className="doctor-med-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                            <input type="text" placeholder="الجرعة" value={med.dosage} onChange={(e) => updateMedication(index, 'dosage', e.target.value)} />
                            <input type="text" placeholder="التكرار" value={med.frequency} onChange={(e) => updateMedication(index, 'frequency', e.target.value)} />
                            <input type="text" placeholder="المدة" value={med.duration} onChange={(e) => updateMedication(index, 'duration', e.target.value)} />
                            <input type="text" placeholder="الكمية (اختياري)" value={med.quantity} onChange={(e) => updateMedication(index, 'quantity', e.target.value)} />
                          </div>
                          <input type="text" placeholder="تعليمات إضافية (اختياري)" value={med.instructions} onChange={(e) => updateMedication(index, 'instructions', e.target.value)} style={{ marginTop: 6 }} />
                          {form.medications.length > 1 && <button type="button" className="btn btn-danger btn-sm" style={{ marginTop: 6 }} onClick={() => removeMedicationRow(index)}>حذف</button>}
                        </div>
                      ))}
                    </div>
                  )}

                  <button className="btn btn-success" style={{ width: '100%', marginTop: 10 }} onClick={submitConsultation} disabled={!form.diagnosis}>
                    {form.noMedicationNeeded ? 'إنهاء الكشف' : 'إرسال الروشتة إلى الصيدلية'}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
