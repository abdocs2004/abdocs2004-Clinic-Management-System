'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, openPdf } from '../../../lib/api';

const DEPTS = { LAB: 'تحاليل المعمل', RADIOLOGY: 'الأشعة' };
const STATUS = { PENDING_PAYMENT: 'بانتظار الدفع', PAID: 'مدفوع', IN_PROGRESS: 'جاري التنفيذ', COMPLETED: 'مكتمل', CANCELLED: 'ملغي' };
const CONTRAST = { NONE: 'بدون صبغة', WITH: 'بصبغة', WITHOUT: 'بدون صبغة', BOTH: 'بصبغة وبدونها' };

const toDraftItem = (s) => ({
  serviceId: s._id, code: s.code, name: s.nameAr, department: s.category, categoryName: s.medicalCategory?.nameAr || '',
  options: s.category === 'RADIOLOGY'
    ? { bodyPart: s.attributes?.bodyPart || '', views: s.attributes?.views || '', contrast: s.attributes?.contrast && s.attributes.contrast !== 'BOTH' ? s.attributes.contrast : (s.attributes?.contrast === 'BOTH' ? '' : 'NONE') }
    : {}
});

/**
 * طلبات الخدمات الطبية (معمل/أشعة) من كتالوج الأدمن. الطبيب يختار الخدمات فقط (بدون أسعار)،
 * والمسودة تُحفظ تلقائيًا وتُرسل للاستقبال تلقائيًا عند "تأكيد الكشف".
 */
export default function MedicalOrderPanel({ visit, editable, registerFlush }) {
  const [open, setOpen] = useState(false);
  const [dept, setDept] = useState('LAB');
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [catId, setCatId] = useState('');
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [priority, setPriority] = useState(false);
  const [orders, setOrders] = useState([]);
  const [results, setResults] = useState({});
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const loaded = useRef(false);
  const timer = useRef(null);
  const inflight = useRef(Promise.resolve());
  const latest = useRef({ items: [], priority: false });
  latest.current = { items, priority };

  const loadOrders = useCallback(async () => {
    try {
      const [data, labs, rads] = await Promise.all([
        api(`/medical-orders/visit/${visit._id}`),
        api(`/lab/visit/${visit._id}`).catch(() => []),
        api(`/radiology/visit/${visit._id}`).catch(() => [])
      ]);
      setOrders(data.orders || []);
      setResults(Object.fromEntries([...(labs || []), ...(rads || [])].map((r) => [String(r._id), r])));
      if (!loaded.current) {
        loaded.current = true;
        if (data.draft) {
          setItems(data.draft.items.map((i) => ({ serviceId: String(i.service), code: i.serviceCode, name: i.serviceName, department: i.department, categoryName: i.categoryName, options: { ...i.options, bodyPart: i.options?.bodyPart || '', views: i.options?.views || '', contrast: i.options?.contrast || '' } })));
          setPriority(Boolean(data.draft.priority));
          setOpen(true);
        }
      }
    } catch (e) { setError(e.message); }
  }, [visit._id]);

  useEffect(() => { loaded.current = false; loadOrders(); }, [loadOrders]);

  useEffect(() => {
    if (!open) return;
    setCatId(''); setQ('');
    api(`/medical-catalog/categories?department=${dept}`).then(setCategories).catch((e) => setError(e.message));
  }, [open, dept]);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => {
      const params = new URLSearchParams({ department: dept, active: 'true' });
      if (catId) params.set('categoryId', catId);
      if (q.trim()) params.set('q', q.trim());
      api(`/medical-catalog/services?${params}`).then(setServices).catch((e) => setError(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [open, dept, catId, q]);

  const persist = useCallback(() => {
    const { items: cur, priority: pr } = latest.current;
    const body = {
      priority: pr,
      items: cur.map((i) => ({
        serviceId: i.serviceId,
        options: i.department === 'RADIOLOGY' ? {
          bodyPart: i.options.bodyPart || undefined, views: i.options.views ? Number(i.options.views) : undefined, contrast: i.options.contrast || undefined
        } : undefined
      }))
    };
    // تسلسل الطلبات حتى لا تتداخل (منع التكرار)
    inflight.current = inflight.current.catch(() => {}).then(async () => {
      setSaving('جارٍ الحفظ…');
      try { await api(`/medical-orders/visit/${visit._id}/draft`, { method: 'PUT', body: JSON.stringify(body) }); setSaving('تم حفظ المسودة'); setError(''); }
      catch (e) { setSaving(''); setError(e.message); throw e; }
    });
    return inflight.current;
  }, [visit._id]);

  const schedule = () => { clearTimeout(timer.current); timer.current = setTimeout(() => { persist().catch(() => {}); }, 500); };

  // يُستدعى قبل تأكيد الكشف لضمان حفظ آخر تعديل
  useEffect(() => {
    registerFlush?.(async () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; await persist(); } else { await inflight.current; } });
    return () => registerFlush?.(null);
  }, [registerFlush, persist]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const selectedIds = useMemo(() => new Set(items.map((i) => i.serviceId)), [items]);
  const add = (s) => { if (selectedIds.has(s._id)) return; setItems((p) => [...p, toDraftItem(s)]); schedule(); };
  const remove = (id) => { setItems((p) => p.filter((i) => i.serviceId !== id)); schedule(); };
  const setOpt = (id, k, v) => { setItems((p) => p.map((i) => (i.serviceId === id ? { ...i, options: { ...i.options, [k]: v } } : i))); schedule(); };

  const viewPdf = (id) => openPdf(`/documents/${id}/file`).catch((e) => setError(e.message));
  const submittedItems = orders.flatMap((o) => o.items.map((i) => ({ ...i, orderStatus: o.status })));

  return (
    <div style={{ marginBottom: 15 }}>
      {error && <div className="alert alert-error">{error}</div>}
      {editable && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(!open)}>
          {open ? 'إخفاء طلبات الخدمات الطبية' : `+ طلبات الخدمات الطبية${items.length ? ` (${items.length})` : ''}`}
        </button>
      )}

      {editable && open && (
        <div className="card" style={{ padding: 12, marginTop: 8 }}>
          <div className="tabs">
            {Object.entries(DEPTS).map(([k, label]) => <div key={k} className={`tab ${dept === k ? 'active' : ''}`} onClick={() => setDept(k)}>{label}</div>)}
          </div>
          <div className="row-wrap" style={{ gap: 8, marginBottom: 8 }}>
            <select value={catId} onChange={(e) => setCatId(e.target.value)} style={{ flex: '1 1 140px' }}>
              <option value="">كل التصنيفات</option>
              {categories.map((c) => <option key={c._id} value={c._id}>{c.nameAr}</option>)}
            </select>
            <input type="search" placeholder="بحث بالاسم أو الكود" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '2 1 160px' }} />
          </div>
          <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid #eee', borderRadius: 6 }}>
            {services.length === 0 ? <p className="muted" style={{ padding: 12, textAlign: 'center' }}>لا توجد خدمات</p> : services.map((s) => (
              <label key={s._id} className="row-wrap" style={{ padding: '6px 10px', borderBottom: '1px solid #f3f3f3', cursor: 'pointer', gap: 8 }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={selectedIds.has(s._id)} onChange={() => (selectedIds.has(s._id) ? remove(s._id) : add(s))} />
                <span>{s.nameAr} <span className="muted">({s.code}{s.medicalCategory?.nameAr ? ` — ${s.medicalCategory.nameAr}` : ''})</span></span>
              </label>
            ))}
          </div>

          <h4 style={{ margin: '12px 0 6px' }}>مراجعة الطلب ({items.length})</h4>
          {items.length === 0 ? <p className="muted">لم يتم اختيار خدمات بعد</p> : items.map((i) => (
            <div key={i.serviceId} className="card" style={{ padding: 8, margin: '6px 0' }}>
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
                <span><span className="badge">{DEPTS[i.department]}</span> <b>{i.name}</b> <span className="muted">({i.code})</span></span>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(i.serviceId)}>إزالة</button>
              </div>
              {i.department === 'RADIOLOGY' && (
                <div className="row-wrap" style={{ gap: 8, marginTop: 6 }}>
                  <input placeholder="الجزء المطلوب" maxLength={80} value={i.options.bodyPart} onChange={(e) => setOpt(i.serviceId, 'bodyPart', e.target.value)} style={{ flex: '2 1 130px' }} />
                  <input type="number" min="1" max="20" placeholder="الأوضاع" value={i.options.views} onChange={(e) => setOpt(i.serviceId, 'views', e.target.value)} style={{ flex: '1 1 80px' }} />
                  <select value={i.options.contrast} onChange={(e) => setOpt(i.serviceId, 'contrast', e.target.value)} style={{ flex: '1 1 120px' }}>
                    <option value="">الصبغة: غير محدد</option><option value="NONE">بدون صبغة</option><option value="WITH">بصبغة</option><option value="BOTH">بصبغة وبدونها</option>
                  </select>
                </div>
              )}
            </div>
          ))}
          <div className="form-group" style={{ marginTop: 8 }}>
            <label><input type="checkbox" style={{ width: 'auto' }} checked={priority} onChange={(e) => { setPriority(e.target.checked); schedule(); }} /> عاجل</label>
          </div>
          <div className="muted">{saving || 'تُحفظ المسودة تلقائيًا وتُرسل للاستقبال عند تأكيد الكشف. الأسعار يحددها الاستقبال من الكتالوج.'}</div>
        </div>
      )}

      {submittedItems.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <b>الخدمات الطبية المطلوبة لهذه الزيارة:</b>
          {submittedItems.map((i) => {
            const st = i.status || (i.orderStatus === 'CANCELLED' ? 'CANCELLED' : 'PENDING_PAYMENT');
            const r = results[String(i._id)];
            return (
              <div key={i._id} className="card" style={{ margin: '8px 0', padding: 10 }}>
                <p><span className="badge">{DEPTS[i.department]}</span> {i.serviceName} <span className="muted">({i.serviceCode})</span> — <b>{STATUS[st] || st}</b></p>
                {i.department === 'RADIOLOGY' && (i.options?.bodyPart || i.options?.contrast) && (
                  <p className="muted">{[i.options.bodyPart, i.options.views ? `${i.options.views} أوضاع` : '', i.options.contrast ? CONTRAST[i.options.contrast] : ''].filter(Boolean).join(' | ')}</p>
                )}
                {r?.result && <p style={{ color: '#155724' }}>النتيجة: {r.result}</p>}
                {r?.resultAttachment && <button type="button" className="btn btn-primary btn-sm" onClick={() => viewPdf(r.resultAttachment._id || r.resultAttachment)}>عرض نتيجة PDF</button>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
