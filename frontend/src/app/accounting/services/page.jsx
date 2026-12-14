'use client';

import { useCallback, useEffect, useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api, requireRole } from '@/lib/api';

const CAT_LABELS = {
  CONSULTATION: 'كشف',
  FOLLOW_UP: 'كشف إعادة',
  ULTRASOUND: 'سونار',
  LAB: 'تحاليل',
  RADIOLOGY: 'أشعة',
  DENTAL: 'أسنان',
  PROCEDURE: 'إجراء',
  OTHER: 'أخرى',
};

const FORM_CATEGORIES = ['CONSULTATION', 'FOLLOW_UP', 'PROCEDURE', 'OTHER'];

export default function AccountingServicesPage() {
  const [items, setItems] = useState([]);
  const [specialties, setSpecialties] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [category, setCategory] = useState('OTHER');
  const [defaultPrice, setDefaultPrice] = useState('0');
  const [specialty, setSpecialty] = useState('');
  const [order, setOrder] = useState(0);
  const [followUpWindowDays, setFollowUpWindowDays] = useState('10');

  const [docPriceTarget, setDocPriceTarget] = useState(null);
  const [docPrices, setDocPrices] = useState([]);

  const load = useCallback(async () => {
    try {
      const [svcs, specs, docs] = await Promise.all([
        api('/services'),
        api('/specialties').catch(() => []),
        api('/payroll/doctors').catch(() => []),
      ]);
      setItems(Array.isArray(svcs) ? svcs : []);
      setSpecialties(Array.isArray(specs) ? specs : []);
      setDoctors(Array.isArray(docs) ? docs : []);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (requireRole('ACCOUNTANT', 'ADMIN')) load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setNameAr('');
    setCategory('OTHER');
    setDefaultPrice('0');
    setSpecialty('');
    setOrder(items.length + 1);
    setFollowUpWindowDays('10');
    setModalOpen(true);
  };

  const openEdit = (it) => {
    setEditing(it);
    setCode(it.code);
    setNameAr(it.nameAr);
    setCategory(it.category);
    setDefaultPrice(String(it.defaultPrice ?? 0));
    setSpecialty(it.specialty?._id || it.specialty?.id || '');
    setOrder(it.order ?? 0);
    setFollowUpWindowDays(String(it.followUpWindowDays ?? 0));
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      if (editing) {
        await api(`/services/${editing._id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nameAr: nameAr.trim(),
            category,
            defaultPrice: Number(defaultPrice || 0),
            specialty: specialty || null,
            order: Number(order),
            ...(category === 'FOLLOW_UP' ? { followUpWindowDays: Number(followUpWindowDays || 0) } : {}),
          }),
        });
      } else {
        await api('/services', {
          method: 'POST',
          body: JSON.stringify({
            code: code.trim().toUpperCase(),
            nameAr: nameAr.trim(),
            category,
            defaultPrice: Number(defaultPrice || 0),
            specialty: specialty || null,
            order: Number(order),
            ...(category === 'FOLLOW_UP' ? { followUpWindowDays: Number(followUpWindowDays || 0) } : {}),
          }),
        });
      }
      setModalOpen(false);
      await load();
    } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  const remove = async (it) => {
    if (!window.confirm(`حذف الخدمة «${it.nameAr}» نهائيًا؟ لا يمكن التراجع.`)) return;
    try {
      await api(`/services/${it._id}`, { method: 'DELETE' });
      await load();
      setMsg({ type: 'success', text: 'تم حذف الخدمة' });
    } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  const toggleActive = async (it) => {
    await api(`/services/${it._id}`, { method: 'PATCH', body: JSON.stringify({ active: !it.active }) });
    await load();
  };

  const saveDoctorPrices = async () => {
    if (!docPriceTarget) return;
    await api(`/services/${docPriceTarget._id}/doctor-prices`, {
      method: 'PUT',
      body: JSON.stringify({ doctorPrices: docPrices.filter((d) => d.doctor && d.price !== '') }),
    });
    setDocPriceTarget(null);
    await load();
  };

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>كتالوج الخدمات والأسعار</h1>
        <button type="button" onClick={openCreate} className="btn btn-primary">إضافة خدمة</button>
      </div>

      {msg && <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: 12 }}>{msg.text}</div>}

      <div className="card">
        {loading ? <p>جارٍ التحميل...</p> : (
          <table className="table">
            <thead>
              <tr>
                <th>الكود</th>
                <th>الاسم</th>
                <th>الفئة</th>
                <th>السعر</th>
                <th>التخصص</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it._id}>
                  <td><code>{it.code}</code></td>
                  <td>
                    {it.nameAr}
                    {it.needsPricing && <span className="badge" style={{ marginRight: 6, background: '#fef3c7', color: '#92400e' }}>يحتاج تسعير</span>}
                  </td>
                  <td>{CAT_LABELS[it.category] || it.category}{it.category === 'FOLLOW_UP' && ` (${it.followUpWindowDays || 0} يوم)`}</td>
                  <td>{it.defaultPrice}</td>
                  <td>{it.specialty?.name || 'عام'}</td>
                  <td>{it.active ? 'فعّال' : 'معطّل'}</td>
                  <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => openEdit(it)} className="btn btn-outline" style={{ padding: '3px 8px', fontSize: 12 }}>تعديل</button>
                    <button type="button" onClick={() => { setDocPriceTarget(it); setDocPrices((it.doctorPrices || []).map((d) => ({ doctor: d.doctor?._id || d.doctor?.id || d.doctor, price: d.price }))); }} className="btn btn-outline" style={{ padding: '3px 8px', fontSize: 12 }}>أسعار الأطباء</button>
                    <button type="button" onClick={() => toggleActive(it)} className="btn btn-outline" style={{ padding: '3px 8px', fontSize: 12 }}>{it.active ? 'تعطيل' : 'تفعيل'}</button>
                    <button type="button" onClick={() => remove(it)} className="btn btn-danger" style={{ padding: '3px 8px', fontSize: 12 }}>حذف</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 460, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>{editing ? 'تعديل خدمة' : 'إضافة خدمة'}</h3>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!editing && <input type="text" className="input" required placeholder="الكود" value={code} onChange={(e) => setCode(e.target.value)} />}
              <input type="text" className="input" required placeholder="الاسم بالعربية" value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
              <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                {FORM_CATEGORIES.map((k) => <option key={k} value={k}>{CAT_LABELS[k]}</option>)}
              </select>
              <div>
                <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>السعر الافتراضي (لأي طبيب ليس له سعر خاص)</label>
                <input type="number" className="input" min={0} step="0.01" placeholder="السعر الافتراضي (لأي طبيب ليس له سعر خاص)" value={defaultPrice} onChange={(e) => setDefaultPrice(e.target.value)} />
                <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>يُستخدم تلقائيًا لأي طبيب لم يُحدَّد له سعر خاص في «أسعار الأطباء»، ويمكن تركه فارغًا أو 0.</div>
              </div>
              {category === 'FOLLOW_UP' && (
                <div>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>مدة إعادة الكشف (أيام من تاريخ الكشف، مع أي طبيب من نفس التخصص)</label>
                  <input type="number" className="input" min={0} max={365} value={followUpWindowDays} onChange={(e) => setFollowUpWindowDays(e.target.value)} />
                  <div className="muted">بعد انتهاء المدة يدفع المريض كشفًا جديدًا كاملًا. اجعل السعر 0 لتكون الإعادة مجانية.</div>
                </div>
              )}
              <select className="input" value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
                <option value="">— عام (كل التخصصات) —</option>
                {specialties.map((s) => <option key={s._id || s.id} value={s._id || s.id}>{s.name}</option>)}
              </select>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" onClick={() => setModalOpen(false)} className="btn btn-outline">إلغاء</button>
                <button type="submit" className="btn btn-primary">حفظ</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {docPriceTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 480, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>أسعار الأطباء — {docPriceTarget.nameAr}</h3>
            {docPrices.map((dp, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <select className="input" value={dp.doctor} onChange={(e) => { const n = [...docPrices]; n[i].doctor = e.target.value; setDocPrices(n); }}>
                  <option value="">— اختر الطبيب —</option>
                  {doctors.map((d) => <option key={d._id || d.id} value={d._id || d.id}>{d.name}</option>)}
                </select>
                <input type="number" className="input" style={{ width: 100 }} min={0} value={dp.price} onChange={(e) => { const n = [...docPrices]; n[i].price = Number(e.target.value); setDocPrices(n); }} />
              </div>
            ))}
            <button type="button" onClick={() => setDocPrices([...docPrices, { doctor: '', price: 0 }])} className="btn btn-outline" style={{ fontSize: 12, marginBottom: 12 }}>+ إضافة طبيب</button>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setDocPriceTarget(null)} className="btn btn-outline">إلغاء</button>
              <button type="button" onClick={saveDoctorPrices} className="btn btn-primary">حفظ</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
