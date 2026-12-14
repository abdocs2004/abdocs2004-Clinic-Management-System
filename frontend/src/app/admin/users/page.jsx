'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

const ROLE_LABELS = { ADMIN: 'إدارة', RECEPTIONIST: 'استقبال', DOCTOR: 'طبيب', PHARMACIST: 'صيدلي', RADIOLOGY: 'أشعة', ACCOUNTANT: 'محاسب', LAB: 'فني مختبر' };
const NON_DOCTOR_ROLES = ['ADMIN', 'RECEPTIONIST', 'PHARMACIST', 'RADIOLOGY', 'ACCOUNTANT', 'LAB'];

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'RECEPTIONIST', referralDiscountPercent: '' });
  const [editTarget, setEditTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { if (requireRole('ADMIN')) load(); }, [roleFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const flash = (message) => { setNotice(message); setTimeout(() => setNotice(''), 2500); };
  const fail = (exception) => setError(exception.message);
  const load = useCallback(() => api(`/admin/users${roleFilter ? `?role=${roleFilter}` : ''}`).then(setUsers).catch(fail), [roleFilter]);

  const createUser = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const body = { ...form, referralDiscountPercent: form.role === 'ADMIN' || form.referralDiscountPercent === '' ? undefined : Number(form.referralDiscountPercent) };
      await api('/admin/users', { method: 'POST', body: JSON.stringify(body) });
      setForm({ name: '', email: '', password: '', role: 'RECEPTIONIST', referralDiscountPercent: '' });
      await load();
      flash('تم إضافة المستخدم بنجاح');
    } catch (exception) { fail(exception); }
  };

  const toggleActive = async (user) => {
    try { await api(`/admin/users/${user.id}/status`, { method: 'PATCH', body: JSON.stringify({ active: !user.active }) }); await load(); }
    catch (exception) { fail(exception); }
  };

  const removeUser = async (user) => {
    if (!window.confirm(`حذف المستخدم «${user.name}» نهائيًا؟ لا يمكن التراجع. (إن كان له سجلات سابقة استخدم التعطيل)`)) return;
    setError('');
    try { await api(`/admin/users/${user.id}`, { method: 'DELETE' }); await load(); flash('تم حذف المستخدم'); } catch (exception) { fail(exception); }
  };

  const submitEdit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const body = { name: editTarget.name, email: editTarget.email };
      if (editTarget.role !== 'ADMIN') body.referralDiscountPercent = Number(editTarget.referralDiscountPercent || 0);
      await api(`/admin/users/${editTarget.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setEditTarget(null);
      await load();
      flash('تم حفظ التعديلات');
    } catch (exception) { fail(exception); }
  };

  const submitReset = async (e) => {
    e.preventDefault();
    try {
      await api(`/admin/users/${resetTarget.id}/reset-password`, { method: 'PATCH', body: JSON.stringify({ password: newPassword }) });
      setResetTarget(null); setNewPassword('');
      flash('تم إعادة تعيين كلمة المرور');
    } catch (exception) { fail(exception); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>إدارة المستخدمين</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}
      <p style={{ textAlign: 'center', color: '#666', marginBottom: 15 }}>لإضافة أو تعديل حسابات الأطباء (مع تحديد التخصص)، استخدم صفحة إدارة الأطباء.</p>

      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 20 }}>
        <div className="card">
          <h2>إضافة مستخدم جديد</h2>
          <form onSubmit={createUser} style={{ marginTop: 15 }}>
            <div className="form-group"><label>الاسم</label><input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div className="form-group"><label>البريد الإلكتروني</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
            <div className="form-group"><label>كلمة المرور</label><input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} required /></div>
            <div className="form-group">
              <label>الدور</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {NON_DOCTOR_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
              </select>
            </div>
            {form.role !== 'ADMIN' && (
              <div className="form-group">
                <label>نسبة خصم أقارب الموظف % (اختياري)</label>
                <input type="number" min="0" max="100" step="0.5" value={form.referralDiscountPercent} onChange={(e) => setForm({ ...form, referralDiscountPercent: e.target.value })} placeholder="0" />
              </div>
            )}
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>إضافة المستخدم</button>
          </form>
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2>المستخدمون ({users.length})</h2>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} style={{ maxWidth: 200 }}>
              <option value="">كل الأدوار</option>
              {Object.entries(ROLE_LABELS).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
            </select>
          </div>
          <div style={{ maxHeight: 600, overflowY: 'auto', marginTop: 15 }}>
            {users.map((user) => (
              <div key={user.id} className="card" style={{ margin: '10px 0', opacity: user.active ? 1 : 0.6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3>{user.name} {!user.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطل</span>}</h3>
                    <p>{user.email}</p>
                    <p>{ROLE_LABELS[user.role]}{user.specialty?.name ? ` — ${user.specialty.name}` : ''}</p>
                    {user.role !== 'ADMIN' && <p style={{ fontSize: 13, color: '#666' }}>خصم الأقارب: {user.referralDiscountPercent || 0}%</p>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => setEditTarget({ ...user, referralDiscountPercent: user.referralDiscountPercent || 0 })}>تعديل</button>
                    <button className="btn btn-danger btn-sm" onClick={() => removeUser(user)}>حذف</button>
                    <button className="btn btn-warning btn-sm" onClick={() => { setResetTarget(user); setNewPassword(''); }}>إعادة تعيين كلمة المرور</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => toggleActive(user)}>{user.active ? 'تعطيل' : 'تفعيل'}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {editTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 420, width: '100%' }}>
            <h2>تعديل: {editTarget.name}</h2>
            <form onSubmit={submitEdit} style={{ marginTop: 15 }}>
              <div className="form-group"><label>الاسم</label><input type="text" value={editTarget.name} onChange={(e) => setEditTarget({ ...editTarget, name: e.target.value })} required /></div>
              <div className="form-group"><label>البريد الإلكتروني</label><input type="email" value={editTarget.email} onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })} required /></div>
              {editTarget.role !== 'ADMIN' && (
                <div className="form-group">
                  <label>نسبة خصم أقارب الموظف %</label>
                  <input type="number" min="0" max="100" step="0.5" value={editTarget.referralDiscountPercent} onChange={(e) => setEditTarget({ ...editTarget, referralDiscountPercent: e.target.value })} />
                </div>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-success" style={{ flex: 1 }}>حفظ</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setEditTarget(null)}>إلغاء</button>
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
