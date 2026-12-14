'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { api, requireRole } from '../../../lib/api';
import AdminNav from '../components/AdminNav';

const DEPTS = { LAB: 'خدمات المعمل', RADIOLOGY: 'خدمات الأشعة' };
const CONTRAST = { '': '—', NONE: 'بدون صبغة', WITH: 'بصبغة', WITHOUT: 'بدون صبغة', BOTH: 'بصبغة وبدونها' };
const emptyForm = { id: null, categoryId: '', code: '', nameAr: '', price: '', description: '', active: true, bodyPart: '', views: '', examKind: '', contrast: '' };

// قارئ CSV بسيط يدعم علامات الاقتباس والفاصلة والفاصلة المنقوطة
function parseCsv(text) {
  const clean = text.replace(/^﻿/, '');
  const delim = (clean.split('\n')[0].match(/;/g) || []).length > (clean.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (q) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && clean[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] || '').trim()])));
}

export default function MedicalServicesAdminPage() {
  const [dept, setDept] = useState('LAB');
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState(null);
  const [catForm, setCatForm] = useState(null);
  const [showCats, setShowCats] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const flash = (m) => { setNotice(m); setTimeout(() => setNotice(''), 2500); };
  const fail = (e) => setError(e.message);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ department: dept });
      if (q.trim()) params.set('q', q.trim());
      if (catFilter) params.set('categoryId', catFilter);
      if (statusFilter) params.set('active', statusFilter);
      const [cats, list] = await Promise.all([api(`/medical-catalog/categories?department=${dept}`), api(`/medical-catalog/services?${params}`)]);
      setCategories(cats); setServices(list);
    } catch (e) { fail(e); } finally { setLoading(false); }
  }, [dept, q, catFilter, statusFilter]);

  useEffect(() => { if (requireRole('ADMIN')) { const t = setTimeout(load, 200); return () => clearTimeout(t); } return undefined; }, [load]);
  useEffect(() => { setCatFilter(''); setForm(null); setImportResult(null); }, [dept]);

  const activeCats = useMemo(() => categories.filter((c) => c.active), [categories]);

  const openNew = () => { setError(''); setForm({ ...emptyForm, categoryId: activeCats[0]?._id || '' }); };
  const openEdit = (s) => {
    setError('');
    setForm({
      id: s._id, categoryId: s.medicalCategory?._id || '', code: s.code, nameAr: s.nameAr, price: s.defaultPrice, description: s.description || '', active: s.active,
      bodyPart: s.attributes?.bodyPart || '', views: s.attributes?.views || '', examKind: s.attributes?.examKind || '', contrast: s.attributes?.contrast || ''
    });
  };

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(''); setBusy(true);
    try {
      const attributes = dept === 'RADIOLOGY'
        ? { bodyPart: form.bodyPart || undefined, views: form.views ? Number(form.views) : undefined, examKind: form.examKind || undefined, contrast: form.contrast || null }
        : undefined;
      const common = { categoryId: form.categoryId, nameAr: form.nameAr, price: Number(form.price), description: form.description, active: form.active, attributes };
      if (form.id) await api(`/medical-catalog/services/${form.id}`, { method: 'PATCH', body: JSON.stringify(common) });
      else await api('/medical-catalog/services', { method: 'POST', body: JSON.stringify({ department: dept, code: form.code || undefined, ...common }) });
      setForm(null); await load(); flash('تم الحفظ');
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  const toggle = async (s) => {
    setError('');
    try { await api(`/medical-catalog/services/${s._id}`, { method: 'PATCH', body: JSON.stringify({ active: !s.active }) }); await load(); } catch (e) { fail(e); }
  };

  const saveCat = async (e) => {
    e.preventDefault(); setError('');
    try {
      if (catForm.id) await api(`/medical-catalog/categories/${catForm.id}`, { method: 'PATCH', body: JSON.stringify({ nameAr: catForm.nameAr }) });
      else await api('/medical-catalog/categories', { method: 'POST', body: JSON.stringify({ department: dept, code: catForm.code, nameAr: catForm.nameAr }) });
      setCatForm(null); await load(); flash('تم حفظ التصنيف');
    } catch (err) { fail(err); }
  };
  const removeCat = async (c) => {
    if (!window.confirm(`حذف التصنيف «${c.nameAr}» نهائيًا؟`)) return;
    try { await api(`/medical-catalog/categories/${c._id}`, { method: 'DELETE' }); await load(); flash('تم حذف التصنيف'); } catch (e) { fail(e); }
  };

  const removeService = async (s) => {
    if (!window.confirm(`حذف الخدمة «${s.nameAr}» نهائيًا؟`)) return;
    try { await api(`/medical-catalog/services/${s._id}`, { method: 'DELETE' }); await load(); flash('تم حذف الخدمة'); } catch (e) { fail(e); }
  };

  const toggleCat = async (c) => {
    try { await api(`/medical-catalog/categories/${c._id}`, { method: 'PATCH', body: JSON.stringify({ active: !c.active }) }); await load(); } catch (e) { fail(e); }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setError(''); setImportResult(null);
    if (!/\.csv$/i.test(file.name)) { setError('الملف يجب أن يكون CSV (احفظ ملف Excel بصيغة CSV UTF-8)'); return; }
    setBusy(true);
    try {
      const rows = parseCsv(await file.text());
      if (!rows.length) throw new Error('الملف فارغ');
      setImportResult(await api('/medical-catalog/services/import', { method: 'POST', body: JSON.stringify({ department: dept, rows }) }));
      await load();
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  const downloadTemplate = () => {
    const head = dept === 'RADIOLOGY' ? 'code,nameAr,category,price,active,description,bodyPart,views,examKind,contrast' : 'code,nameAr,category,price,active,description';
    const ex = dept === 'RADIOLOGY' ? ',أشعة على الصدر,XRAY,150,true,,الصدر,2,,NONE' : ',صورة دم كاملة,CBC,80,true,';
    const blob = new Blob([`﻿${head}\n${ex}\n`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${dept.toLowerCase()}-services-template.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="container">
      <h1 style={{ textAlign: 'center', marginBottom: 20 }}>كتالوج الخدمات الطبية</h1>
      <AdminNav />
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="tabs">
        <Link href="/accounting/services" className="tab" style={{ textDecoration: 'none' }}>خدمات العيادة (الكشف والمتابعة) ↗</Link>
        {Object.entries(DEPTS).map(([k, label]) => (
          <div key={k} className={`tab ${dept === k ? 'active' : ''}`} onClick={() => setDept(k)}>{label}</div>
        ))}
      </div>

      <div className="card">
        <div className="row-wrap" style={{ gap: 8, marginBottom: 12 }}>
          <input type="search" placeholder="بحث بالاسم أو الكود" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '1 1 180px' }} />
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} style={{ flex: '1 1 140px' }}>
            <option value="">كل التصنيفات</option>
            {categories.map((c) => <option key={c._id} value={c._id}>{c.nameAr}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ flex: '1 1 110px' }}>
            <option value="">كل الحالات</option>
            <option value="true">نشط</option>
            <option value="false">غير نشط</option>
          </select>
        </div>
        <div className="row-wrap" style={{ gap: 8, marginBottom: 12 }}>
          <button className="btn btn-primary btn-sm" onClick={openNew}>+ إضافة خدمة</button>
          <button className="btn btn-secondary btn-sm" onClick={() => setShowCats((v) => !v)}>إدارة التصنيفات</button>
          <label className="btn btn-secondary btn-sm" style={{ cursor: busy ? 'wait' : 'pointer', margin: 0 }}>
            استيراد CSV<input type="file" accept=".csv,text/csv" hidden onChange={onFile} disabled={busy} />
          </label>
          <button className="btn btn-outline btn-sm" onClick={downloadTemplate}>تحميل نموذج CSV</button>
        </div>

        {importResult && (
          <div className={`alert ${importResult.errors.length ? 'alert-error' : 'alert-success'}`}>
            تمت إضافة {importResult.created} وتحديث {importResult.updated}{importResult.errors.length ? ` — ${importResult.errors.length} أخطاء:` : ''}
            {importResult.errors.slice(0, 20).map((er) => <div key={er.line}>سطر {er.line}: {er.message}</div>)}
          </div>
        )}

        {showCats && (
          <div className="card" style={{ marginBottom: 12 }}>
            <h3>تصنيفات {DEPTS[dept]}</h3>
            {categories.map((c) => (
              <div key={c._id} className="row-wrap" style={{ justifyContent: 'space-between', padding: '6px 0', opacity: c.active ? 1 : 0.6 }}>
                <span>{c.nameAr} <span className="muted">({c.code} — {c.servicesCount} خدمة)</span></span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-secondary btn-sm" onClick={() => setCatForm({ id: c._id, nameAr: c.nameAr, code: c.code })}>تعديل</button>
                  <button className="btn btn-secondary btn-sm" onClick={() => toggleCat(c)}>{c.active ? 'تعطيل' : 'تفعيل'}</button>
                  <button className="btn btn-danger btn-sm" onClick={() => removeCat(c)}>حذف</button>
                </span>
              </div>
            ))}
            {catForm ? (
              <form onSubmit={saveCat} className="row-wrap" style={{ gap: 8, marginTop: 8 }}>
                {!catForm.id && <input required placeholder="الكود (CBC)" value={catForm.code} onChange={(e) => setCatForm({ ...catForm, code: e.target.value })} style={{ flex: '1 1 100px' }} />}
                <input required placeholder="اسم التصنيف" value={catForm.nameAr} onChange={(e) => setCatForm({ ...catForm, nameAr: e.target.value })} style={{ flex: '2 1 160px' }} />
                <button className="btn btn-primary btn-sm" type="submit">حفظ</button>
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => setCatForm(null)}>إلغاء</button>
              </form>
            ) : <button className="btn btn-outline btn-sm" style={{ marginTop: 8 }} onClick={() => setCatForm({ id: null, code: '', nameAr: '' })}>+ تصنيف جديد</button>}
          </div>
        )}

        {loading ? <p style={{ textAlign: 'center', padding: 20 }}>جارٍ التحميل…</p> : services.length === 0 ? (
          <p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد خدمات مطابقة</p>
        ) : (
          <div className="table-wrap" style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th>الكود</th><th>الخدمة</th><th>التصنيف</th><th>السعر</th>{dept === 'RADIOLOGY' && <th>تفاصيل</th>}<th>الحالة</th><th></th></tr></thead>
              <tbody>
                {services.map((s) => (
                  <tr key={s._id} style={{ opacity: s.active ? 1 : 0.6 }}>
                    <td>{s.code}</td>
                    <td>{s.nameAr}</td>
                    <td>{s.medicalCategory?.nameAr || '—'}</td>
                    <td>{Number(s.defaultPrice).toFixed(2)}</td>
                    {dept === 'RADIOLOGY' && <td className="muted">{[s.attributes?.bodyPart, s.attributes?.views ? `${s.attributes.views} أوضاع` : '', s.attributes?.contrast ? CONTRAST[s.attributes.contrast] : ''].filter(Boolean).join(' | ') || '—'}</td>}
                    <td><span className="badge" style={s.active ? undefined : { background: '#f8d7da', color: '#842029' }}>{s.active ? 'نشط' : 'غير نشط'}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => openEdit(s)}>تعديل</button>{' '}
                      <button className="btn btn-secondary btn-sm" onClick={() => toggle(s)}>{s.active ? 'تعطيل' : 'تفعيل'}</button>
                      <button className="btn btn-danger btn-sm" onClick={() => removeService(s)}>حذف</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {form && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 520, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2>{form.id ? `تعديل ${form.code}` : `إضافة خدمة — ${DEPTS[dept]}`}</h2>
            {error && <div className="alert alert-error">{error}</div>}
            <form onSubmit={save}>
              <div className="form-group"><label>التصنيف *</label>
                <select required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  <option value="">اختر</option>
                  {activeCats.map((c) => <option key={c._id} value={c._id}>{c.nameAr}</option>)}
                </select>
              </div>
              {!form.id && <div className="form-group"><label>الكود (اتركه فارغًا للتوليد التلقائي)</label><input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} maxLength={30} /></div>}
              <div className="form-group"><label>اسم الخدمة *</label><input required maxLength={120} value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} /></div>
              <div className="form-group"><label>السعر *</label><input type="number" required min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></div>
              {dept === 'RADIOLOGY' && (
                <>
                  <div className="form-group"><label>الجزء المفحوص</label><input maxLength={80} value={form.bodyPart} onChange={(e) => setForm({ ...form, bodyPart: e.target.value })} /></div>
                  <div className="form-group"><label>عدد الأوضاع</label><input type="number" min="1" max="20" value={form.views} onChange={(e) => setForm({ ...form, views: e.target.value })} /></div>
                  <div className="form-group"><label>نوع الفحص</label><input maxLength={80} value={form.examKind} onChange={(e) => setForm({ ...form, examKind: e.target.value })} /></div>
                  <div className="form-group"><label>الصبغة</label>
                    <select value={form.contrast} onChange={(e) => setForm({ ...form, contrast: e.target.value })}>
                      <option value="">غير محدد</option><option value="NONE">بدون صبغة</option><option value="WITH">بصبغة</option><option value="BOTH">بصبغة وبدونها</option>
                    </select>
                  </div>
                </>
              )}
              <div className="form-group"><label>وصف (اختياري)</label><textarea rows="2" maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div className="form-group"><label><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> نشط</label></div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setForm(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
