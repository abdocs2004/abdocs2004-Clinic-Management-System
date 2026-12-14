'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

export default function AdminDoctorsPage() {
  const [doctors, setDoctors] = useState([]);
  const [specialties, setSpecialties] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', password: '', specialty: '', roomId: '', referralDiscountPercent: 0 });
  const [editing, setEditing] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { if (requireRole('ADMIN')) refresh(); }, []);

  const flash = (message) => { setNotice(message); setTimeout(() => setNotice(''), 2500); };
  const fail = (exception) => setError(exception.message);

  const loadDoctors = useCallback(() => api('/admin/doctors').then(setDoctors).catch(fail), []);
  const loadSpecialties = useCallback(() => api('/specialties?all=true').then(setSpecialties).catch(fail), []);
  const loadRooms = useCallback(() => api('/rooms').then(setRooms).catch(fail), []);
  const refresh = () => { loadDoctors(); loadSpecialties(); loadRooms(); };

  const createDoctor = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/admin/doctors', { method: 'POST', body: JSON.stringify({ ...form, roomId: form.roomId || null, referralDiscountPercent: Number(form.referralDiscountPercent || 0) }) });
      setForm({ name: '', email: '', password: '', specialty: '', roomId: '', referralDiscountPercent: 0 });
      await loadDoctors();
      flash('تم إضافة الطبيب بنجاح');
    } catch (exception) { fail(exception); }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/admin/doctors/${editing.id}`, { method: 'PUT', body: JSON.stringify({ name: editing.name, email: editing.email, referralDiscountPercent: Number(editing.referralDiscountPercent || 0), specialty: editing.specialty?.id || editing.specialty, roomId: editing.roomId !== undefined ? (editing.roomId || null) : (editing.room?.id || null) }) });
      setEditing(null);
      await loadDoctors();
      flash('تم تحديث بيانات الطبيب');
    } catch (exception) { fail(exception); }
  };

  const toggleActive = async (doctor) => {
    try { await api(`/admin/doctors/${doctor.id}/status`, { method: 'PATCH', body: JSON.stringify({ active: !doctor.active }) }); await loadDoctors(); }
    catch (exception) { fail(exception); }
  };

  const remove = async (doctor) => {
    if (!confirm(`هل أنت متأكد من حذف ${doctor.name}؟ لا يمكن التراجع عن هذا الإجراء.`)) return;
    try { await api(`/admin/doctors/${doctor.id}`, { method: 'DELETE' }); await loadDoctors(); flash('تم حذف الطبيب'); }
    catch (exception) { fail(exception); }
  };

  const submitReset = async (e) => {
    e.preventDefault();
    try {
      await api(`/admin/doctors/${resetTarget.id}/reset-password`, { method: 'PATCH', body: JSON.stringify({ password: newPassword }) });
      setResetTarget(null); setNewPassword('');
      flash('تم إعادة تعيين كلمة المرور');
    } catch (exception) { fail(exception); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>إدارة الأطباء</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 20 }}>
        <div className="card">
          <h2>إضافة طبيب جديد</h2>
          <form onSubmit={createDoctor} style={{ marginTop: 15 }}>
            <div className="form-group"><label>الاسم</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div className="form-group"><label>البريد الإلكتروني</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
            <div className="form-group"><label>كلمة المرور</label><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} required /></div>
            <div className="form-group">
              <label>التخصص</label>
              <select value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} required>
                <option value="" disabled>اختر التخصص</option>
                {specialties.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>الغرفة (اختياري)</label>
              <select value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })}>
                <option value="">بدون غرفة</option>
                {rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>نسبة خصم التوصية على الكشف (%)</label>
              <input type="number" min="0" max="100" step="0.5" value={form.referralDiscountPercent ?? 0} onChange={(e) => setForm({ ...form, referralDiscountPercent: e.target.value })} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>إضافة الطبيب</button>
          </form>
        </div>

        <div className="card">
          <h2>الأطباء ({doctors.length})</h2>
          <div style={{ maxHeight: 600, overflowY: 'auto', marginTop: 15 }}>
            {doctors.map((doctor) => (
              <div key={doctor.id} className="card" style={{ margin: '10px 0', opacity: doctor.active ? 1 : 0.6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3>{doctor.name} {!doctor.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطل</span>}</h3>
                    <p>{doctor.email}</p>
                    <p>التخصص: {doctor.specialty?.name || '—'}{doctor.room?.name ? ` | الغرفة: ${doctor.room.name}` : ''}{doctor.referralDiscountPercent ? ` | خصم التوصية: ${doctor.referralDiscountPercent}%` : ''}</p>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => setEditing(doctor)}>تعديل</button>
                    <button className="btn btn-warning btn-sm" onClick={() => setResetTarget(doctor)}>إعادة تعيين كلمة المرور</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => toggleActive(doctor)}>{doctor.active ? 'تعطيل' : 'تفعيل'}</button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(doctor)}>حذف</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {editing && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 460, width: '100%' }}>
            <h2>تعديل بيانات الطبيب</h2>
            <form onSubmit={saveEdit} style={{ marginTop: 15 }}>
              <div className="form-group"><label>الاسم</label><input type="text" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></div>
              <div className="form-group"><label>البريد الإلكتروني</label><input type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} required /></div>
              <div className="form-group">
                <label>التخصص</label>
                <select value={editing.specialty?.id || editing.specialty || ''} onChange={(e) => setEditing({ ...editing, specialty: e.target.value })} required>
                  {specialties.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>الغرفة</label>
                <select value={editing.roomId !== undefined ? editing.roomId : (editing.room?.id || '')} onChange={(e) => setEditing({ ...editing, roomId: e.target.value })}>
                  <option value="">بدون غرفة</option>
                  {rooms.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
                </select>
              </div>
              <div className="form-group">
              <label>نسبة خصم التوصية على الكشف (%)</label>
              <input type="number" min="0" max="100" step="0.5" value={editing.referralDiscountPercent ?? 0} onChange={(e) => setEditing({ ...editing, referralDiscountPercent: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-success" style={{ flex: 1 }}>حفظ</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setEditing(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <h2>إعادة تعيين كلمة المرور: {resetTarget.name}</h2>
            <form onSubmit={submitReset} style={{ marginTop: 15 }}>
              <div className="form-group"><label>كلمة المرور الجديدة</label><input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required /></div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-success" style={{ flex: 1 }}>حفظ</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setResetTarget(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

