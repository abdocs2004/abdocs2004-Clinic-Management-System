'use client';
import { useState, useEffect } from 'react';

function calcAgeFromDob(dobStr) {
  if (!dobStr) return '';
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return '';
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
  return String(Math.max(0, age));
}

export default function PatientFormModal({ initialPatient = null, onSubmit, onClose, title }) {
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    dateOfBirth: '',
    age: '',
    gender: '',
    address: '',
    emergencyName: '',
    emergencyPhone: '',
    emergencyRelationship: '',
    medicalNotes: '',
    consentGranted: false,
    consentChannel: 'WHATSAPP'
  });

  useEffect(() => {
    if (initialPatient) {
      const dob = initialPatient.dateOfBirth ? String(initialPatient.dateOfBirth).slice(0, 10) : '';
      setForm({
        fullName: initialPatient.fullName || '',
        phone: initialPatient.phone || '',
        dateOfBirth: dob,
        age: dob ? calcAgeFromDob(dob) : (initialPatient.age ?? ''),
        gender: initialPatient.gender || '',
        address: initialPatient.address || '',
        emergencyName: initialPatient.emergencyContact?.name || '',
        emergencyPhone: initialPatient.emergencyContact?.phone || '',
        emergencyRelationship: initialPatient.emergencyContact?.relationship || '',
        medicalNotes: initialPatient.medicalNotes || '',
        consentGranted: Boolean(initialPatient.messagingConsent?.granted),
        consentChannel: initialPatient.messagingConsent?.channel && initialPatient.messagingConsent.channel !== 'NONE'
          ? initialPatient.messagingConsent.channel
          : 'WHATSAPP'
      });
    }
  }, [initialPatient]);

  const calculatedAge = form.dateOfBirth ? calcAgeFromDob(form.dateOfBirth) : '';

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = {
      fullName: form.fullName,
      phone: form.phone,
      ...(form.dateOfBirth ? { dateOfBirth: form.dateOfBirth } : { age: Number(form.age) }),
      ...(form.gender ? { gender: form.gender } : {}),
      ...(form.address ? { address: form.address } : {}),
      ...(form.medicalNotes ? { medicalNotes: form.medicalNotes } : {}),
      emergencyContact: {
        name: form.emergencyName || undefined,
        phone: form.emergencyPhone || undefined,
        relationship: form.emergencyRelationship || undefined
      },
      messagingConsent: {
        granted: form.consentGranted,
        channel: form.consentGranted ? form.consentChannel : 'NONE'
      }
    };
    onSubmit(payload);
  };

  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 540, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2>{title || (initialPatient ? 'تعديل بيانات المريض' : 'إضافة مريض جديد')}</h2>
        <form onSubmit={handleSubmit} style={{ marginTop: 15 }}>
          <div className="form-group"><label>الاسم بالكامل *</label><input type="text" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
          <div className="form-group"><label>رقم الهاتف *</label><input type="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group">
              <label>تاريخ الميلاد</label>
              <input type="date" max={new Date().toISOString().slice(0, 10)} value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
            </div>
            <div className="form-group">
              <label>العمر {form.dateOfBirth ? '(محسوب تلقائيًا)' : '*'}</label>
              <input type="number" min="0" max="130" required={!form.dateOfBirth} disabled={Boolean(form.dateOfBirth)}
                value={form.dateOfBirth ? calculatedAge : form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })} />
            </div>
          </div>
          <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group">
              <label>النوع</label>
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">غير محدد</option>
                <option value="MALE">ذكر</option>
                <option value="FEMALE">أنثى</option>
                <option value="OTHER">أخرى</option>
              </select>
            </div>
            <div className="form-group"><label>العنوان</label><input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          </div>

          <fieldset style={{ border: '1px solid #eee', borderRadius: 6, padding: 10, marginBottom: 12 }}>
            <legend style={{ fontSize: 13, fontWeight: 'bold', padding: '0 6px' }}>جهة الطوارئ (اختياري)</legend>
            <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <input type="text" placeholder="الاسم" value={form.emergencyName} onChange={(e) => setForm({ ...form, emergencyName: e.target.value })} />
              <input type="tel" placeholder="الهاتف" value={form.emergencyPhone} onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })} />
              <input type="text" placeholder="صلة القرابة" value={form.emergencyRelationship} onChange={(e) => setForm({ ...form, emergencyRelationship: e.target.value })} />
            </div>
          </fieldset>

          <div className="form-group"><label>ملاحظات التسجيل</label><textarea rows="2" value={form.medicalNotes} onChange={(e) => setForm({ ...form, medicalNotes: e.target.value })} /></div>

          <div className="form-group" style={{ background: '#f8f9fa', padding: 10, borderRadius: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={form.consentGranted} onChange={(e) => setForm({ ...form, consentGranted: e.target.checked })} />
              <span>يوافق المريض على استلام رسائل التذكير والمتابعة</span>
            </label>
            <p style={{ fontSize: 12, color: '#666', marginTop: 4 }}>لن تتضمن الرسائل أي معلومات طبية.</p>
            {form.consentGranted && (
              <div style={{ marginTop: 8 }}>
                <label>قناة التواصل</label>
                <select value={form.consentChannel} onChange={(e) => setForm({ ...form, consentChannel: e.target.value })}>
                  <option value="WHATSAPP">واتساب</option>
                  <option value="SMS">رسائل نصية (SMS)</option>
                </select>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-success" style={{ flex: 1 }}>حفظ</button>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>إلغاء</button>
          </div>
        </form>
      </div>
    </div>
  );
}

