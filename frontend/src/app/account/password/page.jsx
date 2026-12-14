'use client';
import { useState, useEffect } from 'react';
import { api, requireAuth, setToken } from '../../../lib/api';

export default function ChangePasswordPage() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { requireAuth(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (form.newPassword !== form.confirmPassword) {
      setError('تأكيد كلمة المرور الجديدة غير متطابق');
      return;
    }
    try {
      const data = await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: form.currentPassword, newPassword: form.newPassword })
      });
      if (data?.token) setToken(data.token);
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setNotice('تم تغيير كلمة المرور بنجاح');
    } catch (exception) {
      setError(exception.message);
    }
  };

  return (
    <div className="container">
      <div className="card" style={{ maxWidth: 460, margin: '40px auto' }}>
        <h1 style={{ textAlign: 'center', marginBottom: 20 }}>تغيير كلمة المرور</h1>
        <form onSubmit={submit}>
          <div className="form-group">
            <label>كلمة المرور الحالية</label>
            <input type="password" required value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
          </div>
          <div className="form-group">
            <label>كلمة المرور الجديدة (8 أحرف على الأقل)</label>
            <input type="password" required minLength={8} value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
          </div>
          <div className="form-group">
            <label>تأكيد كلمة المرور الجديدة</label>
            <input type="password" required minLength={8} value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} />
          </div>
          {error && <p style={{ color: '#c0392b', marginBottom: 12 }}>{error}</p>}
          {notice && <p style={{ color: '#155724', marginBottom: 12 }}>{notice}</p>}
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>حفظ كلمة المرور</button>
        </form>
      </div>
    </div>
  );
}
