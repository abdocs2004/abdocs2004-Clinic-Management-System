'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, apiPaginated, apiBlob, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';
import PatientFile from '../../components/patient-file/PatientFile';

const EMPTY = { fullName: '', phone: '', age: '', gender: '', address: '', discountPercent: '', discountNote: '' };

export default function AdminPatientsPage() {
  const [patients, setPatients] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(null); // null | { id?, ...fields }
  const [discount, setDiscount] = useState({ discountPercent: '', discountNote: '' });
  const [busy, setBusy] = useState(false);

  const flash = (m) => { setNotice(m); setTimeout(() => setNotice(''), 2500); };

  const load = useCallback((search = q, st = status) => {
    apiPaginated(`/patients?q=${encodeURIComponent(search)}&page=1&limit=50&active=${st}`)
      .then(({ data }) => {
        setPatients(data);
        setSelected((cur) => (cur ? data.find((p) => p.id === cur.id) || cur : cur));
      })
      .catch((e) => setError(e.message));
  }, [q, status]);

  useEffect(() => { if (requireRole('ADMIN')) load('', 'all'); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (p) => {
    setSelected(p);
    setDiscount({ discountPercent: p.discountPercent || 0, discountNote: p.discountNote || '' });
  };

  const submitForm = async (e, confirmDuplicate = false) => {
    e?.preventDefault();
    setError('');
    setBusy(true);
    const body = {
      fullName: form.fullName, phone: form.phone,
      age: form.age === '' ? undefined : Number(form.age),
      gender: form.gender || undefined,
      address: form.address || undefined,
      ...(form.id ? {} : { discountPercent: form.discountPercent === '' ? undefined : Number(form.discountPercent), discountNote: form.discountNote || undefined }),
      ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
    };
    try {
      const saved = await api(form.id ? `/patients/${form.id}` : '/patients', { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      setForm(null);
      await load();
      if (!form.id) pick(saved);
      flash(form.id ? 'تم حفظ بيانات المريض' : 'تمت إضافة المريض — سيظهر في الاستقبال');
    } catch (ex) {
      if (ex.code === 'DUPLICATE_PHONE' && window.confirm('يوجد مريض مسجل بنفس رقم الهاتف. هل تريد الإضافة رغم ذلك؟')) {
        setBusy(false);
        return submitForm(null, true);
      }
      setError(ex.message);
    } finally { setBusy(false); }
  };

  const saveDiscount = async () => {
    setError('');
    try {
      await api(`/patients/${selected.id}/discount`, { method: 'PATCH', body: JSON.stringify({ discountPercent: Number(discount.discountPercent || 0), discountNote: discount.discountNote }) });
      await load();
      flash('تم حفظ الخصم');
    } catch (ex) { setError(ex.message); }
  };

  const removeRelative = async () => {
    if (!window.confirm('إلغاء تسجيل المريض كقريب موظف؟')) return;
    try { await api(`/patients/${selected.id}/staff-relative`, { method: 'DELETE' }); await load(); flash('تم الإلغاء'); } catch (ex) { setError(ex.message); }
  };

  const toggleActive = async () => {
    const off = selected.active;
    if (!window.confirm(off ? `تعطيل المريض «${selected.fullName}»؟ (يمكن إعادة تفعيله لاحقًا)` : `إعادة تفعيل «${selected.fullName}»؟`)) return;
    try {
      await api(off ? `/patients/${selected.id}` : `/patients/${selected.id}/reactivate`, { method: off ? 'DELETE' : 'POST', ...(off ? { body: JSON.stringify({}) } : {}) });
      await load();
      flash(off ? 'تم تعطيل المريض' : 'تمت إعادة التفعيل');
    } catch (ex) { setError(ex.message); }
  };

  const removePatient = async () => {
    if (!window.confirm(`حذف المريض «${selected.fullName}» نهائيًا؟ لا يمكن التراجع. (لا يُحذف إن كان له زيارات أو فواتير — استخدم التعطيل)`)) return;
    try { await api(`/patients/${selected.id}/permanent`, { method: 'DELETE' }); setSelected(null); await load(); flash('تم حذف المريض'); } catch (ex) { setError(ex.message); }
  };

  const exportExcel = async () => {
    setError('');
    try {
      const blob = await apiBlob(`/patients/export.xlsx?q=${encodeURIComponent(q)}&active=${status}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `patients-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (ex) { setError(ex.message); }
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>المرضى</h1>
      <AdminNav />
      {error && <p style={{ color: '#c0392b', textAlign: 'center', marginBottom: 10 }}>{error}</p>}
      {notice && <p style={{ color: '#155724', textAlign: 'center', marginBottom: 10 }}>{notice}</p>}
      <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 20 }}>
        <div className="card">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ ...EMPTY })}>+ إضافة مريض</button>
            <button type="button" className="btn btn-success btn-sm" onClick={exportExcel}>تصدير Excel</button>
          </div>
          <input type="text" placeholder="بحث بالاسم أو الرقم الطبي أو الهاتف" value={q}
            onChange={(e) => { setQ(e.target.value); load(e.target.value, status); }} style={{ marginBottom: 8, width: '100%' }} />
          <select value={status} onChange={(e) => { setStatus(e.target.value); load(q, e.target.value); }} style={{ marginBottom: 12, width: '100%' }}>
            <option value="all">كل المرضى</option>
            <option value="true">الفعّالون فقط</option>
            <option value="false">المعطّلون فقط</option>
          </select>
          <div style={{ maxHeight: 560, overflowY: 'auto' }}>
            {patients.length === 0 ? <p style={{ textAlign: 'center', color: '#666' }}>لا يوجد مرضى</p> : patients.map((p) => (
              <div key={p.id} className="card" style={{ margin: '8px 0', cursor: 'pointer', background: selected?.id === p.id ? '#f8f9fa' : 'white', opacity: p.active ? 1 : 0.6 }}
                onClick={() => pick(p)}>
                <b>{p.fullName}</b>{' '}
                {p.discount && <span className="badge badge-vip">★ {p.discount.percent}%</span>}{' '}
                {!p.active && <span className="badge" style={{ background: '#f8d7da', color: '#842029' }}>معطّل</span>}
                <div style={{ fontSize: 13, color: '#666' }}>{p.serialNumber} | {p.phone}</div>
              </div>
            ))}
          </div>
        </div>
        <div>
          {selected ? (
            <>
              <div className="card" style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <h3>{selected.fullName}</h3>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm({ id: selected.id, fullName: selected.fullName, phone: selected.phone, age: selected.age ?? '', gender: selected.gender || '', address: selected.address || '' })}>تعديل البيانات</button>
                    <button type="button" className={`btn btn-sm ${selected.active ? 'btn-danger' : 'btn-success'}`} onClick={toggleActive}>{selected.active ? 'تعطيل' : 'تفعيل'}</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={removePatient}>حذف نهائي</button>
                  </div>
                </div>
                <h4 style={{ marginTop: 12 }}>الخصم الدائم</h4>
                <p style={{ fontSize: 13, color: '#666' }}>نسبة مئوية تسري على كل ما يُطلب من المريض (كشف، تحاليل، أشعة، أي خدمة).</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div className="form-group" style={{ flex: '0 0 110px', margin: 0 }}><label>النسبة %</label><input type="number" min="0" max="100" step="0.5" value={discount.discountPercent} onChange={(e) => setDiscount({ ...discount, discountPercent: e.target.value })} /></div>
                  <div className="form-group" style={{ flex: 1, minWidth: 160, margin: 0 }}><label>السبب (اختياري)</label><input type="text" maxLength={200} value={discount.discountNote} onChange={(e) => setDiscount({ ...discount, discountNote: e.target.value })} /></div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={saveDiscount}>حفظ الخصم</button>
                </div>
                {selected.staffRelative && (
                  <p style={{ marginTop: 10, fontSize: 13 }}>
                    مسجّل كقريب موظف{selected.staffRelative.relationship ? ` (${selected.staffRelative.relationship})` : ''} —{' '}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={removeRelative}>إلغاء التسجيل</button>
                  </p>
                )}
                {selected.discount && <p style={{ marginTop: 8, fontSize: 13 }}>الخصم المطبَّق حاليًا: <b>{selected.discount.percent}%</b> — {selected.discount.label}</p>}
              </div>
              <PatientFile patientId={selected.id} />
            </>
          ) : (
            <div className="card" style={{ textAlign: 'center', color: '#666', padding: 40 }}>اختر مريضًا لعرض ملفه</div>
          )}
        </div>
      </div>

      {form && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 460, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2>{form.id ? 'تعديل بيانات المريض' : 'إضافة مريض'}</h2>
            <form onSubmit={submitForm} style={{ marginTop: 12 }}>
              <div className="form-group"><label>الاسم الكامل *</label><input type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required maxLength={120} /></div>
              <div className="form-group"><label>الهاتف *</label><input type="text" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></div>
              <div className="form-group"><label>العمر *</label><input type="number" min="0" max="130" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} required /></div>
              <div className="form-group"><label>النوع</label>
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="">—</option><option value="MALE">ذكر</option><option value="FEMALE">أنثى</option>
                </select>
              </div>
              <div className="form-group"><label>العنوان</label><input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} maxLength={300} /></div>
              {!form.id && (
                <>
                  <div className="form-group"><label>نسبة الخصم الدائم % (اختياري)</label><input type="number" min="0" max="100" step="0.5" value={form.discountPercent} onChange={(e) => setForm({ ...form, discountPercent: e.target.value })} placeholder="0" /></div>
                  <div className="form-group"><label>سبب الخصم</label><input type="text" maxLength={200} value={form.discountNote} onChange={(e) => setForm({ ...form, discountNote: e.target.value })} /></div>
                </>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-success" style={{ flex: 1 }} disabled={busy}>حفظ</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setForm(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
