'use client';

import { useCallback, useEffect, useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api, requireRole } from '../../../lib/api';
import { money } from '../../../lib/payments';

export default function PayrollProfilesPage() {
  const [profiles, setProfiles] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [doctorId, setDoctorId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [baseSalary, setBaseSalary] = useState('0');
  const [profitPercent, setProfitPercent] = useState('0');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, dRes] = await Promise.all([api('/payroll/profiles?limit=100'), api('/payroll/doctors')]);
      setProfiles(Array.isArray(pRes) ? pRes : pRes?.data || []);
      setDoctors(Array.isArray(dRes) ? dRes : dRes?.data || []);
    } catch (e) {
      setErr(e.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (requireRole('ACCOUNTANT', 'ADMIN')) load(); }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr(''); setMsg('');
    const pct = Number(profitPercent || 0);
    if (pct < 0 || pct > 100) { setErr('النسبة يجب أن تكون بين 0 و 100'); return; }
    try {
      await api('/payroll/profiles', {
        method: 'POST',
        body: JSON.stringify({
          doctor: doctorId,
          effectiveFrom,
          baseSalaryCents: Math.round(Number(baseSalary || 0) * 100),
          profitPercentBp: Math.round(pct * 100),
          notes: notes.trim() || undefined,
        }),
      });
      setMsg('تم حفظ الراتب والنسبة بنجاح');
      setNotes('');
      await load();
    } catch (e2) {
      setErr(e2.message || 'تعذر الحفظ');
    }
  };

  const removeProfile = async (p) => {
    if (!window.confirm('حذف هذا الإصدار من الراتب والنسبة نهائيًا؟')) return;
    setErr(''); setMsg('');
    try { await api(`/payroll/profiles/${p._id}`, { method: 'DELETE' }); setMsg('تم الحذف'); await load(); } catch (e2) { setErr(e2.message || 'تعذر الحذف'); }
  };

  return (
    <div className="container">
      <AccountingNav />
      <h1 style={{ marginBottom: 16 }}>راتب الطبيب ونسبته من الأرباح</h1>

      {msg && <div className="alert alert-success">{msg}</div>}
      {err && <div className="alert alert-error">{err}</div>}

      <form className="card" onSubmit={handleSubmit}>
        <h2 style={{ marginBottom: 6, fontSize: 18 }}>تحديد راتب ونسبة (إصدار جديد)</h2>
        <p className="muted" style={{ marginBottom: 12 }}>
          يستحق الطبيب الراتب الأساسي الثابت + نسبة واحدة من صافي ما يدفعه مرضاه (الكشف + التحاليل + الأشعة التي طلبها) بعد الخصم،
          وتُحتسب له عند سداد المريض للفاتورة. مثال: مرضاه دفعوا 20,000 والنسبة 30% ← عمولة 6,000 فوق الراتب.
        </p>
        <div className="grid-auto">
          <div className="form-group">
            <label>الطبيب</label>
            <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} required>
              <option value="">— اختر الطبيب —</option>
              {doctors.map((d) => <option key={d.id || d._id} value={d.id || d._id}>{d.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>تاريخ السريان</label>
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} required />
          </div>
          <div className="form-group">
            <label>الراتب الأساسي الثابت</label>
            <input type="number" min={0} step="0.01" value={baseSalary} onChange={(e) => setBaseSalary(e.target.value)} />
          </div>
          <div className="form-group">
            <label>نسبة الطبيب من الأرباح (%)</label>
            <input type="number" min={0} max={100} step="0.01" value={profitPercent} onChange={(e) => setProfitPercent(e.target.value)} />
          </div>
        </div>
        <div className="form-group">
          <label>ملاحظات</label>
          <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
        </div>
        <button type="submit" className="btn btn-primary">حفظ</button>
      </form>

      <div className="card">
        <h2 style={{ marginBottom: 12, fontSize: 18 }}>سجل الرواتب والنسب</h2>
        {loading ? <p>جارٍ التحميل...</p> : profiles.length === 0 ? (
          <p className="muted">لا توجد ملفات مسجلة بعد.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>الطبيب</th><th>تاريخ السريان</th><th>الراتب الأساسي</th><th>النسبة</th><th></th></tr>
              </thead>
              <tbody>
                {profiles.map((p) => (
                  <tr key={p._id}>
                    <td>{p.doctor?.name || '—'}</td>
                    <td>{new Date(p.effectiveFrom).toLocaleDateString('ar-EG')}</td>
                    <td>{money(Number(p.baseSalaryCents || 0) / 100)}</td>
                    <td>{((p.profitPercentBp || 0) / 100).toFixed(2)}%</td>
                    <td><button type="button" className="btn btn-danger btn-sm" onClick={() => removeProfile(p)}>حذف</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
