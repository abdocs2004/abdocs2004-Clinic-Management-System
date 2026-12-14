'use client';

export default function PatientDetailsModal({ data, statusLabels, onEdit, onDeactivate, onReactivate, onClose }) {
  if (!data) return null;
  const { patient, history = [] } = data;
  const consent = patient.messagingConsent;

  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 620, width: '100%', maxHeight: '88vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2>ملف المريض: {patient.fullName}</h2>
          {!patient.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطّل</span>}
        </div>
        <div style={{ background: '#f8f9fa', padding: 12, borderRadius: 6, marginBottom: 12, fontSize: 14 }}>
          <p><b>الرقم الطبي:</b> {patient.serialNumber} | <b>الهاتف:</b> {patient.phone}</p>
          <p><b>العمر:</b> {patient.age ?? '—'} {patient.dateOfBirth ? `| تاريخ الميلاد: ${new Date(patient.dateOfBirth).toLocaleDateString('ar-EG')}` : ''}</p>
          {patient.address && <p><b>العنوان:</b> {patient.address}</p>}
          {patient.emergencyContact?.name && (
            <p><b>جهة الطوارئ:</b> {patient.emergencyContact.name} ({patient.emergencyContact.relationship || '—'}) — {patient.emergencyContact.phone || '—'}</p>
          )}
          <p><b>موافقة الرسائل:</b> {consent?.granted ? `نعم (${consent.channel === 'SMS' ? 'رسائل نصية' : 'واتساب'})` : 'لا'}</p>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(patient)}>تعديل</button>
          {patient.active ? (
            <button type="button" className="btn btn-danger btn-sm" onClick={() => onDeactivate(patient)}>إلغاء التفعيل</button>
          ) : (
            <button type="button" className="btn btn-success btn-sm" onClick={() => onReactivate(patient.id)}>إعادة تفعيل</button>
          )}
        </div>

        <h3 style={{ marginBottom: 8 }}>الزيارات السابقة ({history.length})</h3>
        {history.length === 0 ? (
          <p style={{ padding: 16, textAlign: 'center', color: '#666' }}>لا توجد زيارات سابقة</p>
        ) : history.map(({ visit }) => (
          <div key={visit._id} className="card" style={{ margin: '8px 0' }}>
            <p><b>{new Date(visit.visitDate).toLocaleDateString('ar-EG')}</b> — {visit.specialty?.name} — الحالة: {statusLabels[visit.status]?.text || visit.status}</p>
            {visit.doctor?.name && <p>الطبيب: {visit.doctor.name}</p>}
          </div>
        ))}
        <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: 10 }} onClick={onClose}>إغلاق</button>
      </div>
    </div>
  );
}

