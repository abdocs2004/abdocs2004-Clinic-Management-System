'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, requireRole } from '../../lib/api';
import AllergyAlert from '../components/patient-file/AllergyAlert';
import { useLiveRefresh } from '../components/useLiveRefresh';

const STATUS_COLORS = { PENDING: '#ffc107', PARTIALLY_DISPENSED: '#fd7e14', COMPLETED: '#28a745' };
const STATUS_TEXT = { PENDING: 'في انتظار الصرف', PARTIALLY_DISPENSED: 'صرف جزئي', COMPLETED: 'مكتمل' };

export default function PharmacyPage() {
  const [prescriptions, setPrescriptions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [patientSafety, setPatientSafety] = useState(null);
  const [checkedItems, setCheckedItems] = useState({});
  const [pharmacyNotes, setPharmacyNotes] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [patientPrescriptions, setPatientPrescriptions] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { if (requireRole('PHARMACIST')) loadPrescriptions(); }, []);

  const flash = (message) => { setNotice(message); setTimeout(() => setNotice(''), 2500); };
  const fail = (exception) => setError(exception.message);

  const loadPrescriptions = useCallback(() => api('/prescriptions').then(setPrescriptions).catch(fail), []);
  useLiveRefresh(['prescription.changed'], loadPrescriptions);

  const runSearch = async (value) => {
    setSearchTerm(value);
    if (!value.trim()) { setSearchResults([]); return; }
    try { setSearchResults(await api(`/prescriptions/patients/search?q=${encodeURIComponent(value)}`)); }
    catch (exception) { fail(exception); }
  };

  const openPrescriptionsForPatient = async (patient) => {
    try {
      const list = await api(`/prescriptions/patients/${patient._id}`);
      if (list.length === 0) { flash('لا توجد روشتات لهذا المريض'); return; }
      setSearchResults([]); setSearchTerm('');
      if (list.length === 1 && list[0].status !== 'COMPLETED') {
        setPatientPrescriptions(null);
        openPrescription(list[0]);
        return;
      }
      const sorted = [...list].sort((a, b) => (a.status !== 'COMPLETED' && b.status === 'COMPLETED' ? -1 : a.status === 'COMPLETED' && b.status !== 'COMPLETED' ? 1 : 0));
      setPatientPrescriptions({ patient, list: sorted });
    } catch (exception) { fail(exception); }
  };

  const openPrescription = async (prescription) => {
    try {
      const full = await api(`/prescriptions/${prescription._id}`);
      setSelected(full);
      setPatientSafety(null);
      if (full.patient?._id) {
        api(`/patients/${full.patient._id}`).then(setPatientSafety).catch(() => {});
      }
      setCheckedItems(Object.fromEntries(full.items.filter((item) => !item.dispensed).map((item) => [item._id, true])));
      setPharmacyNotes(full.pharmacyNotes || '');
    } catch (exception) { fail(exception); }
  };

  const dispense = async () => {
    if (!selected) return;
    const itemIds = Object.entries(checkedItems).filter(([, checked]) => checked).map(([id]) => id);
    if (itemIds.length === 0) { setError('اختر دواءً واحداً على الأقل لصرفه'); return; }
    try {
      const updated = await api(`/prescriptions/${selected._id}/dispense`, { method: 'PATCH', body: JSON.stringify({ itemIds, pharmacyNotes }) });
      setSelected(updated);
      await loadPrescriptions();
      flash('تم صرف الدواء بنجاح');
    } catch (exception) { fail(exception); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>لوحة تحكم الصيدلية</h1>
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      <div className="card" style={{ marginBottom: 10 }}>
        <label>البحث عن مريض (بالاسم أو الرقم الطبي)</label>
        <input type="text" value={searchTerm} onChange={(e) => runSearch(e.target.value)} placeholder="ادخل الاسم أو الرقم الطبي" />
        {searchResults.length > 0 && (
          <div style={{ marginTop: 10 }}>
            {searchResults.map((patient) => (
              <div key={patient._id} className="card" style={{ margin: '6px 0', cursor: 'pointer' }} onClick={() => openPrescriptionsForPatient(patient)}>
                {patient.fullName} — {patient.serialNumber} — {patient.age} سنة
              </div>
            ))}
          </div>
        )}
        {patientPrescriptions && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #eee' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <b>روشتات المريض: {patientPrescriptions.patient.fullName} ({patientPrescriptions.list.length})</b>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPatientPrescriptions(null)}>إغلاق</button>
            </div>
            {patientPrescriptions.list.map((prescription) => {
              const incomplete = prescription.status !== 'COMPLETED';
              return (
                <div
                  key={prescription._id}
                  className="card"
                  style={{
                    margin: '6px 0',
                    cursor: 'pointer',
                    borderRight: `4px solid ${STATUS_COLORS[prescription.status]}`,
                    backgroundColor: incomplete ? '#fffdf5' : '#f8f9fa'
                  }}
                  onClick={() => openPrescription(prescription)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div>
                      <span>{new Date(prescription.createdAt).toLocaleDateString('ar-EG')}</span>
                      {' — '}
                      <span>{prescription.diagnosis?.length > 60 ? `${prescription.diagnosis.slice(0, 60)}...` : prescription.diagnosis}</span>
                    </div>
                    <span className="badge" style={{ backgroundColor: STATUS_COLORS[prescription.status], color: prescription.status === 'PENDING' ? '#000' : '#fff' }}>
                      {STATUS_TEXT[prescription.status]}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div className="card">
          <h2>الروشتات الواردة ({prescriptions.length})</h2>
          <div style={{ marginTop: 20, maxHeight: 600, overflowY: 'auto' }}>
            {prescriptions.length === 0 ? <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد روشتات في انتظار الصرف</p> : prescriptions.map((prescription) => (
              <div key={prescription._id} className="card"
                style={{ borderRight: `4px solid ${STATUS_COLORS[prescription.status]}`, margin: '10px 0', cursor: 'pointer', backgroundColor: selected?._id === prescription._id ? '#f8f9fa' : 'white' }}
                onClick={() => openPrescription(prescription)}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <div>
                    <h3>{prescription.patient?.fullName}</h3>
                    <p>الرقم الطبي: {prescription.patient?.serialNumber}</p>
                    <p>{prescription.doctor?.specialty?.name} — د. {prescription.doctor?.name}</p>
                    <p>التاريخ: {new Date(prescription.createdAt).toLocaleDateString('ar-EG')}</p>
                    <p style={{ color: STATUS_COLORS[prescription.status], fontWeight: 'bold' }}>{STATUS_TEXT[prescription.status]}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h2>تفاصيل الروشتة</h2>
          {!selected ? (
            <p style={{ textAlign: 'center', color: '#666', padding: '40px 20px' }}>اختر روشتة من القائمة أو ابحث عن مريض</p>
          ) : (
            <div style={{ marginTop: 20 }}>
              <AllergyAlert allergies={patientSafety?.allergies} currentMedications={patientSafety?.currentMedications} showMedications />
              <div style={{ backgroundColor: '#fff3cd', padding: 15, borderRadius: 5, marginBottom: 20 }}>
                <h3>مريض: {selected.patient?.fullName}</h3>
                <p>الرقم الطبي: {selected.patient?.serialNumber} | العمر: {selected.patient?.age} سنة</p>
                <p>الطبيب: {selected.doctor?.name} {selected.doctor?.specialty?.name ? `— ${selected.doctor.specialty.name}` : ''}</p>
                <p>التاريخ: {new Date(selected.createdAt).toLocaleDateString('ar-EG')}</p>
                {selected.dispensedAt && <p>تم الصرف الكامل في: {new Date(selected.dispensedAt).toLocaleString('ar-EG')}</p>}
              </div>

              <div className="form-group">
                <label>التشخيص</label>
                <div style={{ padding: 10, backgroundColor: '#f8f9fa', borderRadius: 5, border: '1px solid #ddd' }}>{selected.diagnosis}</div>
              </div>

              <div className="form-group">
                <label>ملاحظات الدكتور</label>
                <div style={{ padding: 10, backgroundColor: '#f8f9fa', borderRadius: 5, border: '1px solid #ddd', minHeight: 40 }}>{selected.medicalNotes || 'لا توجد ملاحظات'}</div>
              </div>

              <div className="form-group">
                <label>الأدوية المطلوبة</label>
                <div style={{ padding: 12, backgroundColor: '#e7f3ff', borderRadius: 5, border: '1px solid #b3d7ff' }}>
                  {selected.items.map((item) => (
                    <div key={item._id} style={{ padding: 8, margin: '5px 0', backgroundColor: 'white', borderRadius: 3, border: '1px solid #dee2e6', display: 'flex', alignItems: 'center', gap: 8 }}>
                      {selected.status !== 'COMPLETED' && !item.dispensed && (
                        <input type="checkbox" checked={!!checkedItems[item._id]} onChange={(e) => setCheckedItems({ ...checkedItems, [item._id]: e.target.checked })} />
                      )}
                      <div style={{ flex: 1 }}>
                        <b>{item.medication}</b> — {item.dosage} — {item.frequency} — {item.duration}{item.quantity ? ` — الكمية: ${item.quantity}` : ''}
                        {item.instructions && <div style={{ fontSize: 13, color: '#555' }}>تعليمات: {item.instructions}</div>}
                        {item.dispensed && <span className="badge" style={{ background: '#d4edda', color: '#155724' }}>تم الصرف</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="form-group"><label>ملاحظات الصيدلية</label><textarea rows="2" value={pharmacyNotes} onChange={(e) => setPharmacyNotes(e.target.value)} /></div>

              {selected.status !== 'COMPLETED' ? (
                <button className="btn btn-success" style={{ width: '100%', marginTop: 10 }} onClick={dispense}>✓ تأكيد صرف الأدوية المحددة</button>
              ) : (
                <div style={{ textAlign: 'center', padding: 20, backgroundColor: '#d4edda', color: '#155724', borderRadius: 5, marginTop: 10 }}>
                  <h4>✓ تم صرف الدواء</h4>
                  <p>تم الانتهاء من هذه الروشتة</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
