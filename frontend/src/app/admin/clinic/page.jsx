'use client';

import { useEffect, useState } from 'react';
import AdminNav from '../components/AdminNav';
import { api, apiUpload, requireRole } from '@/lib/api';
import { BRAND } from '@/lib/brand';

export default function AdminClinicPage() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [currency, setCurrency] = useState('ج.م');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [logoV, setLogoV] = useState(Date.now());
  const [logoBusy, setLogoBusy] = useState(false);

  const uploadLogo = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setLogoBusy(true); setMsg(null);
    try {
      const fd = new FormData(); fd.append('logo', file);
      await apiUpload('/admin/clinic/logo', fd);
      setLogoV(Date.now());
      setMsg({ type: 'success', text: 'تم تحديث الشعار وتطبيقه على كل المستندات والواجهات' });
    } catch (err) { setMsg({ type: 'error', text: err.message }); } finally { setLogoBusy(false); }
  };
  const resetLogo = async () => {
    if (!confirm('العودة إلى الشعار الافتراضي؟')) return;
    setLogoBusy(true); setMsg(null);
    try { await api('/admin/clinic/logo', { method: 'DELETE' }); setLogoV(Date.now()); setMsg({ type: 'success', text: 'تمت إعادة الشعار الافتراضي' }); }
    catch (err) { setMsg({ type: 'error', text: err.message }); } finally { setLogoBusy(false); }
  };

  useEffect(() => {
    if (!requireRole('ADMIN')) return;
    api('/clinic/profile')
      .then((d) => {
        if (d) {
          setName(d.name || '');
          setPhone(d.phone || '');
          setAddress(d.address || '');
          setCurrency(d.currency || 'ج.م');
        }
      })
      .catch((e) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await api('/admin/clinic/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          address: address.trim(),
          currency: currency.trim() || 'ج.م',
        }),
      });
      setMsg({ type: 'success', text: 'تم حفظ بيانات العيادة بنجاح' });
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="container" dir="rtl">
      <AdminNav />
      <h1 style={{ fontSize: 22, marginBottom: 16 }}>بيانات العيادة</h1>
      <p className="muted" style={{ marginBottom: 12 }}>أي تعديل هنا (الاسم، الهاتف، العنوان، العملة، الشعار) يُطبَّق تلقائيًا على كل المستندات والواجهات.</p>

      {msg && <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: 14 }}>{msg.text}</div>}

      <div className="card" style={{ maxWidth: 560, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>شعار المركز</h3>
        <img src={`${BRAND.logo}?v=${logoV}`} alt="الشعار" style={{ maxWidth: 240, maxHeight: 160, height: 'auto', display: 'block', marginBottom: 10, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }} />
        <div className="row-wrap" style={{ gap: 8 }}>
          <label className="btn btn-primary" style={{ cursor: logoBusy ? 'wait' : 'pointer', margin: 0 }}>
            {logoBusy ? 'جارٍ الرفع...' : 'رفع شعار جديد'}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={uploadLogo} disabled={logoBusy} />
          </label>
          <button type="button" className="btn btn-outline" onClick={resetLogo} disabled={logoBusy}>العودة للشعار الافتراضي</button>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>PNG أو JPG أو WEBP حتى 1.5 ميجابايت. يظهر الشعار الجديد في الفواتير والإيصالات والتقارير والمرفقات وصفحة الدخول وشاشة العرض.</p>
      </div>

      <div className="card" style={{ maxWidth: 560 }}>
        {loading ? (
          <p>جارٍ التحميل...</p>
        ) : (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>اسم العيادة</label>
              <input type="text" className="input" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>رقم الهاتف</label>
              <input type="text" className="input" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>العنوان</label>
              <input type="text" className="input" maxLength={200} value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>العملة</label>
              <input type="text" className="input" maxLength={10} value={currency} onChange={(e) => setCurrency(e.target.value)} />
            </div>
            <div>
              <button type="submit" disabled={saving} className="btn btn-primary">
                {saving ? 'جارٍ الحفظ...' : 'حفظ البيانات'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
