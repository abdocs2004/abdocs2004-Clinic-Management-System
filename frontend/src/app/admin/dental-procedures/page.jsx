'use client';

import { useCallback, useEffect, useState } from 'react';
import AdminNav from '../components/AdminNav';
import { api, requireRole } from '@/lib/api';
import { STATUS_LABELS_AR } from '../../components/dental/teethData';

const DENTITION_LABELS = { BOTH: 'الكل', PERMANENT: 'دائمة', PRIMARY: 'لبنية' };
const SCOPE_LABELS = { TOOTH: 'سن', MOUTH: 'الفم كله' };

export default function AdminDentalProceduresPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [dentition, setDentition] = useState('BOTH');
  const [scope, setScope] = useState('TOOTH');
  const [resultStatus, setResultStatus] = useState('TREATED');
  const [defaultPrice, setDefaultPrice] = useState('');
  const [order, setOrder] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await api('/dental-procedures');
      setItems(Array.isArray(res) ? res : []);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (requireRole('ADMIN')) load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setNameAr('');
    setDentition('BOTH');
    setScope('TOOTH');
    setResultStatus('TREATED');
    setDefaultPrice('');
    setOrder(items.length + 1);
    setModalOpen(true);
  };

  const openEdit = (it) => {
    setEditing(it);
    setCode(it.code);
    setNameAr(it.nameAr);
    setDentition(it.dentition);
    setScope(it.scope || 'TOOTH');
    setResultStatus(it.resultStatus);
    setDefaultPrice(it.defaultPrice ?? '');
    setOrder(it.order ?? 0);
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setMsg(null);
    try {
      if (editing) {
        await api(`/dental-procedures/${editing._id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nameAr: nameAr.trim(),
            dentition,
            scope,
            resultStatus,
            defaultPrice: defaultPrice === '' ? null : Number(defaultPrice),
            order: Number(order),
          }),
        });
        setMsg({ type: 'success', text: 'تم تحديث الإجراء' });
      } else {
        await api('/dental-procedures', {
          method: 'POST',
          body: JSON.stringify({
            code: code.trim().toUpperCase(),
            nameAr: nameAr.trim(),
            dentition,
            scope,
            resultStatus,
            defaultPrice: defaultPrice === '' ? undefined : Number(defaultPrice),
            order: Number(order),
          }),
        });
        setMsg({ type: 'success', text: 'تمت إضافة الإجراء' });
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  };

  const remove = async (it) => {
    if (!window.confirm(`حذف الإجراء «${it.nameAr}» نهائيًا؟ لا يمكن التراجع.`)) return;
    try {
      await api(`/dental-procedures/${it._id}`, { method: 'DELETE' });
      await load();
      setMsg({ type: 'success', text: 'تم حذف الإجراء' });
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  };

  const toggleActive = async (it) => {
    try {
      await api(`/dental-procedures/${it._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !it.active }),
      });
      await load();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="container" dir="rtl">
      <AdminNav />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>كتالوج إجراءات الأسنان</h1>
        <button type="button" onClick={openCreate} className="btn btn-primary">إضافة إجراء</button>
      </div>

      {msg && <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: 14 }}>{msg.text}</div>}

      <div className="card">
        {loading ? (
          <p>جارٍ التحميل...</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>الترتيب</th>
                <th>الكود</th>
                <th>الاسم</th>
                <th>النطاق</th>
                <th>نوع الأسنان</th>
                <th>النتيجة</th>
                <th>السعر</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it._id}>
                  <td>{it.order}</td>
                  <td><code>{it.code}</code></td>
                  <td>{it.nameAr}</td>
                  <td>{SCOPE_LABELS[it.scope || 'TOOTH']}</td>
                  <td>{DENTITION_LABELS[it.dentition] || it.dentition}</td>
                  <td>{STATUS_LABELS_AR[it.resultStatus] || it.resultStatus}</td>
                  <td>{it.defaultPrice != null ? it.defaultPrice : '—'}</td>
                  <td>
                    <span className="badge" style={{ background: it.active ? '#dcfce7' : '#fee2e2', color: it.active ? '#166534' : '#991b1b' }}>
                      {it.active ? 'فعّال' : 'معطّل'}
                    </span>
                  </td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    <button type="button" onClick={() => openEdit(it)} className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12 }}>تعديل</button>
                    <button type="button" onClick={() => toggleActive(it)} className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12 }}>
                      {it.active ? 'تعطيل' : 'تفعيل'}
                    </button>
                    <button type="button" onClick={() => remove(it)} className="btn btn-danger" style={{ padding: '4px 10px', fontSize: 12 }}>حذف</button>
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
            <h3 style={{ marginTop: 0 }}>{editing ? 'تعديل إجراء' : 'إضافة إجراء جديد'}</h3>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!editing && (
                <div>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الكود (حروف إنجليزية كبيرة)</label>
                  <input type="text" className="input" required maxLength={30} value={code} onChange={(e) => setCode(e.target.value)} />
                </div>
              )}
              <div>
                <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الاسم بالعربية</label>
                <input type="text" className="input" required maxLength={60} value={nameAr} onChange={(e) => setNameAr(e.target.value)} />
              </div>
              <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>النطاق</label>
                  <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
                    <option value="TOOTH">سن</option>
                    <option value="MOUTH">الفم كله</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>نوع الأسنان</label>
                  <select className="input" value={dentition} onChange={(e) => setDentition(e.target.value)}>
                    <option value="BOTH">الكل</option>
                    <option value="PERMANENT">دائمة</option>
                    <option value="PRIMARY">لبنية</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>النتيجة على المخطط</label>
                  <select className="input" value={resultStatus} onChange={(e) => setResultStatus(e.target.value)}>
                    {Object.entries(STATUS_LABELS_AR).filter(([k]) => k !== 'HEALTHY' && k !== 'IN_PROGRESS').map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                    <option value="NONE">بدون تغيير</option>
                  </select>
                </div>
              </div>
              <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>السعر الافتراضي (اختياري)</label>
                  <input type="number" className="input" min={0} value={defaultPrice} onChange={(e) => setDefaultPrice(e.target.value)} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الترتيب</label>
                  <input type="number" className="input" value={order} onChange={(e) => setOrder(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setModalOpen(false)} className="btn btn-outline">إلغاء</button>
                <button type="submit" className="btn btn-primary">حفظ</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
