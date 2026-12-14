'use client';

export default function DuplicatePatientModal({ matches = [], onOpenPatient, onReactivate, onConfirmNew, onClose }) {
  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 540, width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
        <h2 style={{ color: '#842029', marginBottom: 8 }}>تنبيه: رقم الهاتف مسجل مسبقًا</h2>
        <p style={{ color: '#555', marginBottom: 12 }}>وُجدت ملفات مرضى مطابقة لرقم الهاتف المدخل:</p>
        {matches.map((m) => (
          <div key={m.id} className="card" style={{ margin: '8px 0', borderRight: '4px solid #ffc107' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <b>{m.fullName}</b> ({m.serialNumber})
                <div style={{ fontSize: 13, color: '#666' }}>العمر: {m.age ?? '—'}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                  {m.sameName && <span className="badge" style={{ background: '#fff3cd', color: '#856404' }}>نفس الاسم</span>}
                  {!m.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطّل</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenPatient(m.id)}>فتح ملف هذا المريض</button>
                {!m.active && (
                  <button type="button" className="btn btn-success btn-sm" onClick={() => onReactivate(m.id)}>إعادة تفعيل</button>
                )}
              </div>
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
          <button type="button" className="btn btn-warning" style={{ flex: 1 }} onClick={onConfirmNew}>تسجيل كمريض جديد رغم ذلك</button>
          <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </div>
  );
}

