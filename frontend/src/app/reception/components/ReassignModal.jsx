'use client';
import { useState, useEffect } from 'react';
import { getDoctorsLoad } from '../../../lib/api';

export default function ReassignModal({ visit, onConfirm, onClose }) {
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visit?.specialty?._id) return;
    getDoctorsLoad(visit.specialty._id)
      .then((list) => {
        const others = list.filter((d) => String(d.id) !== String(visit.doctor?._id));
        setDoctors(others);
        if (others[0]) setDoctorId(others[0].id);
      })
      .catch((e) => setError(e.message));
  }, [visit]);

  const submit = (e) => {
    e.preventDefault();
    if (!doctorId) return;
    onConfirm(doctorId);
  };

  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 420, width: '100%' }}>
        <h2>تحويل الزيارة لطبيب آخر</h2>
        <p style={{ margin: '8px 0', color: '#555' }}>المريض: {visit.patient?.fullName} ({visit.queueCode || `#${visit.queueNumber}`})</p>
        {error && <p style={{ color: '#c0392b', marginBottom: 8 }}>{error}</p>}
        {doctors.length === 0 ? (
          <p style={{ color: '#666', padding: 12 }}>لا يوجد طبيب آخر فعّال في نفس التخصص</p>
        ) : (
          <form onSubmit={submit}>
            <div className="form-group">
              <label>اختر الطبيب</label>
              <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} required>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (انتظار: {d.activeLoad}{d.roomName ? ` — ${d.roomName}` : ''})
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>تحويل</button>
              <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>إلغاء</button>
            </div>
          </form>
        )}
        {doctors.length === 0 && (
          <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: 8 }} onClick={onClose}>إغلاق</button>
        )}
      </div>
    </div>
  );
}

