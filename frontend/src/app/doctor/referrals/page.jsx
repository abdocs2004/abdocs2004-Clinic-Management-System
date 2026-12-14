'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, requireRole } from '../../../lib/api';

const EMPTY = { fullName: '', phone: '', relationship: '', notes: '' };

export default function DoctorReferralsPage() {
  const [data, setData] = useState({ discountPercent: 0, items: [] });
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => api('/referrals/mine').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { if (requireRole('DOCTOR', 'LAB', 'RADIOLOGY', 'PHARMACIST')) load(); }, [load]);

  const flash = (m) => { setNotice(m); setTimeout(() => setNotice(''), 2500); };

  const submit = async (e) => {
    e.preventDefault(); setError('');
    try {
      await api('/referrals', { method: 'POST', body: JSON.stringify({
        fullName: form.fullName.trim(), phone: form.phone.trim(),
        ...(form.relationship.trim() ? { relationship: form.relationship.trim() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {})
      }) });
      setForm(EMPTY); flash('تمت إضافة القريب؛ سيظهر للاستقبال بعلامة «مميز»'); load();
    } catch (err) { setError(err.message); }
  };

  const remove = async (item) => {
    if (!window.confirm(`إزالة ${item.fullName} من قائمة التوصية؟`)) return;
    try { await api(`/referrals/${item._id}`, { method: 'DELETE' }); load(); }
    catch (err) { setError(err.message); }
  };

  return (
    <div className="container">
      <h1 style={{ marginBottom: 8 }}>توصية</h1>
      <p className="muted" style={{ marginBottom: 12 }}>
        سجّل أقاربك ومعارفك هنا؛ يظهرون في الاستقبال بعلامة «مميز» ويحصلون على خصم
        {' '}<b>{data.discountPercent || 0}%</b> على كل الكشوفات والتحاليل والأشعة وأي خدمة في المركز (يتكرر في كل زيارة). نسبة الخصم تحددها الإدارة.
      </p>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <form className="card" onSubmit={submit}>
        <h2 style={{ fontSize: 18, marginBottom: 10 }}>إضافة قريب</h2>
        <div className="grid-auto">
          <div className="form-group"><label>الاسم</label><input type="text" required minLength={2} maxLength={120} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
          <div className="form-group"><label>رقم الهاتف</label><input type="tel" required minLength={5} maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="form-group"><label>صلة القرابة</label><input type="text" maxLength={60} value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })} /></div>
          <div className="form-group"><label>ملاحظات</label><input type="text" maxLength={200} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
        <button type="submit" className="btn btn-primary">إضافة</button>
      </form>

      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>الاسم</th><th>الهاتف</th><th>الصلة</th><th>ملاحظات</th><th></th></tr></thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20, color: '#666' }}>لا يوجد أقارب مسجلون</td></tr>}
            {data.items.map((i) => (
              <tr key={i._id}>
                <td>{i.fullName}</td><td dir="ltr">{i.phone}</td><td>{i.relationship || '—'}</td><td>{i.notes || '—'}</td>
                <td><button type="button" className="btn btn-danger btn-sm" onClick={() => remove(i)}>إزالة</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
