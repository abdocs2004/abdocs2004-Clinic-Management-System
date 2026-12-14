'use client';
import { useState } from 'react';
import { updateClinicalProfile } from '../../../lib/api';

const BLOOD_TYPES = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function ClinicalProfileModal({ patient, onSaved, onClose }) {
  const [bloodType, setBloodType] = useState(patient.bloodType || '');
  const [allergies, setAllergies] = useState(patient.allergies?.length ? patient.allergies : []);
  const [chronicConditions, setChronicConditions] = useState(patient.chronicConditions?.length ? patient.chronicConditions : []);
  const [currentMedications, setCurrentMedications] = useState(patient.currentMedications?.length ? patient.currentMedications : []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (allergies.length > 30) { setError('الحد الأقصى للحساسية هو 30 عنصرًا'); return; }
    if (chronicConditions.length > 30) { setError('الحد الأقصى للأمراض المزمنة هو 30 عنصرًا'); return; }
    if (currentMedications.length > 40) { setError('الحد الأقصى للأدوية المستمرة هو 40 عنصرًا'); return; }

    setSaving(true);
    try {
      const updated = await updateClinicalProfile(patient.id || patient._id, {
        bloodType: bloodType || null,
        allergies: allergies.filter((a) => a.name?.trim()),
        chronicConditions: chronicConditions.filter((c) => c.name?.trim()),
        currentMedications: currentMedications.filter((m) => m.name?.trim())
      });
      onSaved(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 620, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2>تعديل الملف الطبي الثابت</h2>
        {error && <p style={{ color: '#c0392b', margin: '8px 0' }}>{error}</p>}
        <form onSubmit={submit} style={{ marginTop: 12 }}>
          <div className="form-group">
            <label>فصيلة الدم</label>
            <select value={bloodType} onChange={(e) => setBloodType(e.target.value)}>
              {BLOOD_TYPES.map((bt) => <option key={bt || 'none'} value={bt}>{bt || 'غير محددة'}</option>)}
            </select>
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <b>الحساسية ({allergies.length}/30)</b>
              <button type="button" className="btn btn-primary btn-sm" disabled={allergies.length >= 30}
                onClick={() => setAllergies([...allergies, { name: '', reaction: '', severity: 'MODERATE' }])}>+ إضافة</button>
            </div>
            {allergies.map((a, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.2fr 1fr auto', gap: 6, marginBottom: 6 }}>
                <input type="text" placeholder="اسم الحساسية *" value={a.name} onChange={(e) => { const next = [...allergies]; next[idx] = { ...next[idx], name: e.target.value }; setAllergies(next); }} />
                <input type="text" placeholder="رد الفعل" value={a.reaction || ''} onChange={(e) => { const next = [...allergies]; next[idx] = { ...next[idx], reaction: e.target.value }; setAllergies(next); }} />
                <select value={a.severity || 'MODERATE'} onChange={(e) => { const next = [...allergies]; next[idx] = { ...next[idx], severity: e.target.value }; setAllergies(next); }}>
                  <option value="MILD">خفيفة</option>
                  <option value="MODERATE">متوسطة</option>
                  <option value="SEVERE">شديدة</option>
                </select>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setAllergies(allergies.filter((_, i) => i !== idx))}>حذف</button>
              </div>
            ))}
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <b>الأمراض المزمنة ({chronicConditions.length}/30)</b>
              <button type="button" className="btn btn-primary btn-sm" disabled={chronicConditions.length >= 30}
                onClick={() => setChronicConditions([...chronicConditions, { name: '', notes: '' }])}>+ إضافة</button>
            </div>
            {chronicConditions.map((c, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr auto', gap: 6, marginBottom: 6 }}>
                <input type="text" placeholder="اسم المرض *" value={c.name} onChange={(e) => { const next = [...chronicConditions]; next[idx] = { ...next[idx], name: e.target.value }; setChronicConditions(next); }} />
                <input type="text" placeholder="ملاحظات" value={c.notes || ''} onChange={(e) => { const next = [...chronicConditions]; next[idx] = { ...next[idx], notes: e.target.value }; setChronicConditions(next); }} />
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setChronicConditions(chronicConditions.filter((_, i) => i !== idx))}>حذف</button>
              </div>
            ))}
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <b>الأدوية المستمرة ({currentMedications.length}/40)</b>
              <button type="button" className="btn btn-primary btn-sm" disabled={currentMedications.length >= 40}
                onClick={() => setCurrentMedications([...currentMedications, { name: '', dose: '', notes: '' }])}>+ إضافة</button>
            </div>
            {currentMedications.map((m, idx) => (
              <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr 1fr auto', gap: 6, marginBottom: 6 }}>
                <input type="text" placeholder="اسم الدواء *" value={m.name} onChange={(e) => { const next = [...currentMedications]; next[idx] = { ...next[idx], name: e.target.value }; setCurrentMedications(next); }} />
                <input type="text" placeholder="الجرعة" value={m.dose || ''} onChange={(e) => { const next = [...currentMedications]; next[idx] = { ...next[idx], dose: e.target.value }; setCurrentMedications(next); }} />
                <input type="text" placeholder="ملاحظات" value={m.notes || ''} onChange={(e) => { const next = [...currentMedications]; next[idx] = { ...next[idx], notes: e.target.value }; setCurrentMedications(next); }} />
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setCurrentMedications(currentMedications.filter((_, i) => i !== idx))}>حذف</button>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-success" style={{ flex: 1 }} disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ'}</button>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>إلغاء</button>
          </div>
        </form>
      </div>
    </div>
  );
}

