'use client';
import { useState, useEffect } from 'react';
import { BRAND } from '@/lib/brand';
import { useClinic } from '@/lib/useClinic';
import { login, ROLE_HOME } from '../../lib/api';

export default function LoginPage() {
  const clinic = useClinic();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('expired') === '1') {
      setError('انتهت الجلسة، يرجى تسجيل الدخول من جديد');
    }
  }, []);
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const user = await login(form.email, form.password);
      window.location.href = ROLE_HOME[user.role] || '/login';
    } catch (exception) { setError(exception.message); }
  };
  return <div className="container"><div className="card" style={{ maxWidth: 460, margin: '60px auto' }}>
    <img src={BRAND.logo} alt={clinic.name} style={{ display: 'block', margin: '0 auto 8px', maxWidth: 220, height: 'auto' }} />
    <h1 style={{ textAlign: 'center', marginBottom: 10, fontSize: 22 }}>{clinic.name}</h1>
    <p style={{ textAlign: 'center', color: '#666', marginBottom: 25 }}>تسجيل دخول الموظفين</p>
    <form onSubmit={submit}>
      <div className="form-group"><label>البريد الإلكتروني</label><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
      <div className="form-group"><label>كلمة المرور</label><input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
      {error && <p style={{ color: '#c0392b', marginBottom: 12 }}>{error}</p>}
      <button className="btn btn-primary" style={{ width: '100%' }}>دخول آمن</button>
    </form>
  </div></div>;
}
