'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

export default function AdminRoomsPage() {
  const [rooms, setRooms] = useState([]);
  const [form, setForm] = useState({ name: '', code: '' });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 2500); };
  const fail = (err) => setError(err.message);
  const load = useCallback(() => api('/rooms?all=true').then(setRooms).catch(fail), []);

  useEffect(() => { if (requireRole('ADMIN')) load(); }, [load]);

  const createRoom = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/rooms', { method: 'POST', body: JSON.stringify(form) });
      setForm({ name: '', code: '' });
      await load();
      flash('تم إضافة الغرفة بنجاح');
    } catch (err) { fail(err); }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/rooms/${editing._id}`, { method: 'PATCH', body: JSON.stringify({ name: editing.name, code: editing.code }) });
      setEditing(null);
      await load();
      flash('تم تحديث الغرفة');
    } catch (err) { fail(err); }
  };

  const remove = async (room) => {
    if (!window.confirm(`حذف الغرفة «${room.name}» نهائيًا؟ لا يمكن التراجع.`)) return;
    setError('');
    try { await api(`/rooms/${room._id}`, { method: 'DELETE' }); await load(); flash('تم حذف الغرفة'); } catch (err) { fail(err); }
  };

  const toggleActive = async (room) => {
    setError('');
    try {
      await api(`/rooms/${room._id}`, { method: 'PATCH', body: JSON.stringify({ active: !room.active }) });
      await load();
    } catch (err) { fail(err); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>إدارة الغرف</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 20 }}>
        <div className="card">
          <h2>إضافة غرفة جديدة</h2>
          <form onSubmit={createRoom} style={{ marginTop: 15 }}>
            <div className="form-group"><label>اسم الغرفة *</label><input type="text" required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="form-group"><label>الرمز (اختياري)</label><input type="text" maxLength={10} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>إضافة الغرفة</button>
          </form>
        </div>

        <div className="card">
          <h2>الغرف ({rooms.length})</h2>
          <div style={{ maxHeight: 600, overflowY: 'auto', marginTop: 15 }}>
            {rooms.map((room) => (
              <div key={room._id} className="card" style={{ margin: '10px 0', opacity: room.active ? 1 : 0.6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <h3>{room.name} {!room.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطّلة</span>}</h3>
                    {room.code && <p>الرمز: {room.code}</p>}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => setEditing(room)}>تعديل</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => toggleActive(room)}>{room.active ? 'تعطيل' : 'تفعيل'}</button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(room)}>حذف</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {editing && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <h2>تعديل الغرفة</h2>
            <form onSubmit={saveEdit} style={{ marginTop: 15 }}>
              <div className="form-group"><label>اسم الغرفة</label><input type="text" required maxLength={60} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
              <div className="form-group"><label>الرمز</label><input type="text" maxLength={10} value={editing.code || ''} onChange={(e) => setEditing({ ...editing, code: e.target.value })} /></div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-success" style={{ flex: 1 }}>حفظ</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setEditing(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
