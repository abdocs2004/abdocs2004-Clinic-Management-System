'use client';

import { useEffect, useState } from 'react';
import AccountingNav from '../components/AccountingNav';
import { api, requireRole } from '@/lib/api';

export default function AccountingSettingsPage() {
  const [overdueDays, setOverdueDays] = useState(30);
  const [receiptFooter, setReceiptFooter] = useState('');
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!requireRole('ACCOUNTANT', 'ADMIN')) return;
    api('/billing/config').then((c) => {
      if (!c) return;
      setOverdueDays(c.overdueDays ?? 30);
      setReceiptFooter(c.receiptFooter || '');
    }).catch(() => {});
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await api('/billing/config', {
        method: 'PUT',
        body: JSON.stringify({
          overdueDays: Number(overdueDays),
          receiptFooter: receiptFooter.trim(),
        }),
      });
      setMsg({ type: 'success', text: 'تم حفظ إعدادات الفوترة' });
    } catch (err) { setMsg({ type: 'error', text: err.message }); }
    finally { setSaving(false); }
  };

  return (
    <div className="container" dir="rtl">
      <AccountingNav />
      <h1 style={{ fontSize: 22, marginBottom: 14 }}>إعدادات الفوترة والصندوق</h1>
      {msg && <div className={`alert ${msg.type === 'error' ? 'alert-error' : 'alert-success'}`} style={{ marginBottom: 12 }}>{msg.text}</div>}

      <div className="card" style={{ maxWidth: 560 }}>
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div><label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>عمر الفاتورة المتأخرة (أيام: 1-365)</label><input type="number" className="input" min={1} max={365} value={overdueDays} onChange={(e) => setOverdueDays(e.target.value)} /><div className="muted">الفواتير غير المدفوعة، لا علاقة له بإعادة الكشف.</div></div>
          <div><label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الملاحظة الثابتة أسفل الفاتورة والإيصال (≤300 حرف)</label><textarea className="input" rows={3} maxLength={300} value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} /><div className="muted">تظهر في أسفل فاتورة PDF التي تُنشأ عند تسجيل المريض.</div></div>
          <div className="muted">مدة إعادة الكشف المجانية تُحدَّد الآن من «كتالوج الخدمات» في خدمة إعادة الكشف.</div>
          <div><button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}</button></div>
        </form>
      </div>
    </div>
  );
}
