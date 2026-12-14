'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

export default function AdminSpecialtiesPage() {
  const [specialties, setSpecialties] = useState([]);
  const [form, setForm] = useState({ name: '', code: '', description: '', queuePrefix: '', uiProfile: 'GENERAL' });
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { if (requireRole('ADMIN')) load(); }, []);

  const flash = (message) => { setNotice(message); setTimeout(() => setNotice(''), 2500); };
  const fail = (exception) => setError(exception.message);
  const load = useCallback(() => api('/specialties?all=true').then(setSpecialties).catch(fail), []);

  const createSpecialty = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/specialties', { method: 'POST', body: JSON.stringify(form) });
      setForm({ name: '', code: '', description: '', queuePrefix: '', uiProfile: 'GENERAL' });
      await load();
      flash('تم إضافة التخصص بنجاح');
    } catch (exception) { fail(exception); }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/specialties/${editing.id}`, { method: 'PUT', body: JSON.stringify({ name: editing.name, code: editing.code, description: editing.description, queuePrefix: editing.queuePrefix || '', uiProfile: editing.uiProfile || 'GENERAL' }) });
      setEditing(null);
      await load();
      flash('تم تحديث التخصص');
    } catch (exception) { fail(exception); }
  };

  const remove = async (specialty) => {
    if (!window.confirm(`حذف التخصص «${specialty.name}» نهائيًا؟ لا يمكن التراجع.`)) return;
    setError('');
    try { await api(`/specialties/${specialty.id}`, { method: 'DELETE' }); await load(); flash('تم حذف التخصص'); } catch (exception) { fail(exception); }
  };

  const toggleActive = async (specialty) => {
    try { await api(`/specialties/${specialty.id}/status`, { method: 'PATCH', body: JSON.stringify({ active: !specialty.active }) }); await load(); }
    catch (exception) { fail(exception); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>إدارة التخصصات</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}

      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 20 }}>
        <div className="card">
          <h2>إضافة تخصص جديد</h2>
          <form onSubmit={createSpecialty} style={{ marginTop: 15 }}>
            <div className="form-group"><label>اسم التخصص</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div className="form-group"><label>الرمز (بالإنجليزية، بدون مسافات)</label><input type="text" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} required /></div>
            <div className="form-group"><label>رمز الطابور (حتى 3 أحرف، اختياري)</label><input type="text" maxLength={3} value={form.queuePrefix} onChange={(e) => setForm({ ...form, queuePrefix: e.target.value })} /></div>
            <div className="form-group"><label>ملف العرض</label><select value={form.uiProfile} onChange={(e) => setForm({ ...form, uiProfile: e.target.value })}><option value="GENERAL">عام</option><option value="DENTAL">أسنان</option></select></div>
            <div className="form-group"><label>وصف (اختياري)</label><textarea rows="2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>إضافة التخصص</button>
          </form>
        </div>

        <div className="card">
          <h2>التخصصات ({specialties.length})</h2>
          <div style={{ maxHeight: 600, overflowY: 'auto', marginTop: 15 }}>
            {specialties.map((specialty) => (
              <div key={specialty.id} className="card" style={{ margin: '10px 0', opacity: specialty.active ? 1 : 0.6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3>{specialty.name} {!specialty.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطل</span>}</h3>
                    <p>الرمز: {specialty.code} | البادئة الفعلية: {specialty.effectivePrefix}</p>
                    {specialty.description && <p>{specialty.description}</p>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => setEditing(specialty)}>تعديل</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => toggleActive(specialty)}>{specialty.active ? 'تعطيل' : 'تفعيل'}</button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(specialty)}>حذف</button>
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
            <h2>تعديل التخصص</h2>
            <form onSubmit={saveEdit} style={{ marginTop: 15 }}>
              <div className="form-group"><label>اسم التخصص</label><input type="text" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></div>
              <div className="form-group"><label>الرمز</label><input type="text" value={editing.code} onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })} required /></div>
              <div className="form-group"><label>رمز الطابور (حتى 3 أحرف)</label><input type="text" maxLength={3} value={editing.queuePrefix || ''} onChange={(e) => setEditing({ ...editing, queuePrefix: e.target.value })} /></div>
              <div className="form-group"><label>ملف العرض</label><select value={editing.uiProfile || 'GENERAL'} onChange={(e) => setEditing({ ...editing, uiProfile: e.target.value })}><option value="GENERAL">عام</option><option value="DENTAL">أسنان</option></select></div>
              <div className="form-group"><label>وصف</label><textarea rows="2" value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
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
