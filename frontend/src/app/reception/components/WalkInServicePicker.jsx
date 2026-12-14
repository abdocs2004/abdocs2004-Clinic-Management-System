'use client';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../lib/api';
import { money } from '../../../lib/payments';

const DEPT_LABEL = { LAB: 'تحاليل', RADIOLOGY: 'أشعة' };

const toPicked = (s) => ({
  serviceId: s._id, code: s.code, name: s.nameAr, price: Number(s.defaultPrice) || 0, department: s.category,
  options: s.category === 'RADIOLOGY'
    ? { bodyPart: s.attributes?.bodyPart || '', views: s.attributes?.views || '', contrast: s.attributes?.contrast && s.attributes.contrast !== 'BOTH' ? s.attributes.contrast : '' }
    : {},
});

/** اختيار خدمات التحاليل/الأشعة لمريض خارجي من كتالوج الأدمن (السعر تلقائي من الكتالوج). */
export default function WalkInServicePicker({ department, picked, onChange }) {
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [catId, setCatId] = useState('');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setCatId(''); setQ('');
    api(`/medical-catalog/categories?department=${department}`).then((c) => setCategories(c.filter((x) => x.active))).catch((e) => setError(e.message));
  }, [department]);

  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams({ department, active: 'true' });
      if (catId) params.set('categoryId', catId);
      if (q.trim()) params.set('q', q.trim());
      api(`/medical-catalog/services?${params}`).then((l) => { setServices(l); setError(''); }).catch((e) => setError(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [department, catId, q]);

  const ids = useMemo(() => new Set(picked.map((p) => p.serviceId)), [picked]);
  const toggle = (s) => onChange(ids.has(s._id) ? picked.filter((p) => p.serviceId !== s._id) : [...picked, toPicked(s)]);
  const setOpt = (id, k, v) => onChange(picked.map((p) => (p.serviceId === id ? { ...p, options: { ...p.options, [k]: v } } : p)));

  return (
    <div className="form-group">
      <label>اختر {DEPT_LABEL[department]}</label>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="row-wrap" style={{ gap: 8, marginBottom: 6 }}>
        <select value={catId} onChange={(e) => setCatId(e.target.value)} style={{ flex: '1 1 130px' }}>
          <option value="">كل التصنيفات</option>
          {categories.map((c) => <option key={c._id} value={c._id}>{c.nameAr}</option>)}
        </select>
        <input type="search" placeholder="بحث بالاسم أو الكود" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '2 1 150px' }} />
      </div>
      <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #eee', borderRadius: 6 }}>
        {services.length === 0 ? <p className="muted" style={{ padding: 12, textAlign: 'center' }}>لا توجد خدمات (يضيفها الأدمن من الخدمات الطبية)</p> : services.map((s) => (
          <label key={s._id} className="row-wrap" style={{ padding: '6px 10px', borderBottom: '1px solid #f3f3f3', cursor: 'pointer', gap: 8, justifyContent: 'space-between' }}>
            <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={ids.has(s._id)} onChange={() => toggle(s)} />
              <span>{s.nameAr} <span className="muted">({s.code})</span></span>
            </span>
            <b>{money(s.defaultPrice)}</b>
          </label>
        ))}
      </div>

      {picked.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {picked.map((p) => (
            <div key={p.serviceId} className="card" style={{ padding: 8, margin: '6px 0' }}>
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
                <span>{p.name} <span className="muted">({p.code})</span></span>
                <span><b>{money(p.price)}</b> <button type="button" className="btn btn-danger btn-sm" onClick={() => onChange(picked.filter((x) => x.serviceId !== p.serviceId))}>إزالة</button></span>
              </div>
              {department === 'RADIOLOGY' && (
                <div className="row-wrap" style={{ gap: 8, marginTop: 6 }}>
                  <input placeholder="الجزء المطلوب" maxLength={80} value={p.options.bodyPart} onChange={(e) => setOpt(p.serviceId, 'bodyPart', e.target.value)} style={{ flex: '2 1 120px' }} />
                  <input type="number" min="1" max="20" placeholder="الأوضاع" value={p.options.views} onChange={(e) => setOpt(p.serviceId, 'views', e.target.value)} style={{ flex: '1 1 70px' }} />
                  <select value={p.options.contrast} onChange={(e) => setOpt(p.serviceId, 'contrast', e.target.value)} style={{ flex: '1 1 110px' }}>
                    <option value="">الصبغة: غير محدد</option><option value="NONE">بدون صبغة</option><option value="WITH">بصبغة</option><option value="BOTH">بصبغة وبدونها</option>
                  </select>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// الإجمالي بعد خصم المريض الدائم (يُحسب لكل بند بالتقريب نفسه الذي يستخدمه الخادم)
export const pickedGross = (picked) => Math.round(picked.reduce((s, p) => s + p.price * 100, 0)) / 100;
export const pickedTotal = (picked, percent = 0) => {
  const pct = Math.min(100, Math.max(0, Number(percent) || 0));
  const cents = picked.reduce((s, p) => {
    const line = Math.round(p.price * 100);
    return s + line - (pct > 0 ? Math.round((line * pct) / 100) : 0);
  }, 0);
  return cents / 100;
};
export const pickedPayload = (picked) => picked.map((p) => ({
  serviceId: p.serviceId,
  ...(p.department === 'RADIOLOGY' ? { options: { bodyPart: p.options.bodyPart || undefined, views: p.options.views ? Number(p.options.views) : undefined, contrast: p.options.contrast || undefined } } : {}),
}));
