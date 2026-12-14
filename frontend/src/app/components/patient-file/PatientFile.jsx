'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, can, getUser, getPatientTimeline } from '../../../lib/api';
import { PATIENT_FILE_TABS } from './tabs';
import AllergyAlert from './AllergyAlert';
import ClinicalProfileModal from './ClinicalProfileModal';
import AttachmentsTab from './AttachmentsTab';
import PatientDentalTab from './PatientDentalTab';

const TYPE_ICONS = { visit: '🩺', prescription: '💊', radiology: '🩻', attachment: '📎' };
const FILTER_CHIPS = [
  { key: '', label: 'الكل', perm: 'patients:timeline' },
  { key: 'visit', label: 'زيارات', perm: 'patients:timeline' },
  { key: 'prescription', label: 'روشتات', perm: 'timeline:clinical' },
  { key: 'radiology', label: 'أشعة', perm: 'timeline:clinical' },
  { key: 'attachment', label: 'مرفقات', perm: 'timeline:clinical' }
];

export default function PatientFile({ patientId }) {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('overview');
  const [patient, setPatient] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [timelineMeta, setTimelineMeta] = useState({ page: 1, pages: 1, total: 0 });
  const [typeFilter, setTypeFilter] = useState('');
  const [editingClinical, setEditingClinical] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setUser(getUser()); }, []);

  useEffect(() => {
    if (!patientId) return;
    setError('');
    api(`/patients/${patientId}`).then(setPatient).catch((e) => setError(e.message));
  }, [patientId]);

  const loadTimeline = useCallback((page = 1, append = false, types = typeFilter) => {
    if (!patientId) return;
    getPatientTimeline(patientId, { page, limit: 20, types })
      .then(({ data, meta }) => {
        setTimeline((prev) => (append ? [...prev, ...data] : data));
        if (meta) setTimelineMeta(meta);
      })
      .catch((e) => setError(e.message));
  }, [patientId, typeFilter]);

  useEffect(() => {
    if (tab === 'timeline' && patientId) {
      loadTimeline(1, false, typeFilter);
    }
  }, [tab, patientId, typeFilter, loadTimeline]);

  const visibleTabs = PATIENT_FILE_TABS.filter((t) => !t.perm || can(user, t.perm));
  const visibleChips = FILTER_CHIPS.filter((c) => !c.perm || can(user, c.perm));

  if (!patientId) return null;

  return (
    <div className="card" style={{ marginTop: 12 }}>
      {error && <p style={{ color: '#c0392b', marginBottom: 8 }}>{error}</p>}

      <div className="tabs">
        {visibleTabs.map((t) => (
          <div key={t.key} className={`tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
            {t.label}
          </div>
        ))}
      </div>

      {tab === 'overview' && patient && (
        <div>
          <AllergyAlert allergies={patient.allergies} />
          <div style={{ background: '#f8f9fa', padding: 12, borderRadius: 6, marginBottom: 12 }}>
            <h3>{patient.fullName} ({patient.serialNumber})</h3>
            <p>العمر: {patient.age ?? '—'} | الهاتف: {patient.phone}</p>
            {patient.address && <p>العنوان: {patient.address}</p>}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h3>الملف الطبي الثابت</h3>
            {can(user, 'patients:clinical-update') && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditingClinical(true)}>تعديل</button>
            )}
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            <p><b>فصيلة الدم:</b> {patient.bloodType || 'غير محددة'}</p>
            <div>
              <b>الحساسية:</b>{' '}
              {patient.allergies?.length ? patient.allergies.map((a, i) => (
                <span key={i} className="badge" style={{ background: a.severity === 'SEVERE' ? '#842029' : '#dc3545', color: 'white', marginLeft: 6 }}>
                  {a.name}{a.reaction ? ` (${a.reaction})` : ''}
                </span>
              )) : 'لا توجد'}
            </div>
            <div>
              <b>الأمراض المزمنة:</b>{' '}
              {patient.chronicConditions?.length ? patient.chronicConditions.map((c) => c.name).join('، ') : 'لا توجد'}
            </div>
            <div>
              <b>الأدوية المستمرة:</b>{' '}
              {patient.currentMedications?.length ? patient.currentMedications.map((m) => `${m.name}${m.dose ? ` (${m.dose})` : ''}`).join('، ') : 'لا توجد'}
            </div>
          </div>
        </div>
      )}

      {tab === 'timeline' && (
        <div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {visibleChips.map((chip) => (
              <button key={chip.key || 'all'} type="button"
                className={`btn btn-sm ${typeFilter === chip.key ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTypeFilter(chip.key)}>
                {chip.label}
              </button>
            ))}
          </div>

          {timeline.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد أحداث في الخط الزمني</p>
          ) : (
            <div style={{ borderRight: '2px solid #dee2e6', paddingRight: 14 }}>
              {timeline.map((item) => (
                <div key={`${item.type}-${item.id}`} className="card" style={{ margin: '8px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <b>{TYPE_ICONS[item.type] || '•'} {item.title}</b>
                    <span style={{ fontSize: 12, color: '#666' }}>{new Date(item.at).toLocaleString('ar-EG')}</span>
                  </div>
                  <p style={{ marginTop: 4, color: '#444' }}>{item.summary}</p>
                </div>
              ))}
            </div>
          )}

          {timelineMeta.page < timelineMeta.pages && (
            <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: 10 }}
              onClick={() => loadTimeline(timelineMeta.page + 1, true, typeFilter)}>
              تحميل المزيد
            </button>
          )}
        </div>
      )}

      {tab === 'attachments' && <AttachmentsTab patientId={patientId} />}
      {tab === 'dental' && <PatientDentalTab patientId={patientId} />}

      {editingClinical && patient && (
        <ClinicalProfileModal
          patient={patient}
          onSaved={(updated) => { setPatient(updated); setEditingClinical(false); }}
          onClose={() => setEditingClinical(false)}
        />
      )}
    </div>
  );
}
