'use client';

import { Suspense, useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { useSearchParams } from 'next/navigation';
import { api, requireRole } from '@/lib/api';

function DayClosingPrintContent() {
  const searchParams = useSearchParams();
  const day = searchParams.get('day') || '';
  const [clinic, setClinic] = useState({ name: BRAND.name, phone: '', address: BRAND.address, currency: 'ج.م' });
  const [closing, setClosing] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!requireRole('ACCOUNTANT', 'ADMIN') || !day) return;
    Promise.all([
      api('/clinic/profile').catch(() => null),
      api(`/closing/${day}`).catch(() => api(`/closing/${day}/preview`).then((p) => ({ dayKey: day, snapshot: p.snapshot }))),
    ])
      .then(([cl, dc]) => {
        if (cl) setClinic(cl);
        setClosing(dc);
      })
      .finally(() => setLoading(false));
  }, [day]);

  if (loading) return <div style={{ padding: 20 }}>جارٍ التحميل...</div>;
  if (!closing) return <div style={{ padding: 20 }}>لا توجد بيانات لهذا اليوم</div>;

  const s = closing.snapshot || {};
  const cur = clinic.currency || 'ج.م';

  return (
    <div dir="rtl" style={{ maxWidth: 850, margin: '0 auto', padding: 20, background: '#fff', color: '#0f172a' }}>
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print { .no-print { display: none !important; } }
      `}</style>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
        <button type="button" onClick={() => window.history.back()} className="btn btn-outline">رجوع</button>
        <button type="button" onClick={() => window.print()} className="btn btn-primary">طباعة</button>
      </div>
      <header style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #0f172a', paddingBottom: 10, marginBottom: 14 }}>
        <div><img src={BRAND.logo} alt="" style={{ height: 56, width: 'auto', display: 'block', marginBottom: 4 }} /><h1 style={{ margin: 0, fontSize: 20 }}>{clinic.name}</h1><div style={{ fontSize: 12 }}>{clinic.address} {clinic.phone}</div></div>
        <div style={{ textAlign: 'left', fontSize: 12 }}><div style={{ fontWeight: 700, fontSize: 16 }}>تقرير إقفال اليوم: {closing.dayKey}</div></div>
      </header>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
        <div><strong>الفواتير:</strong> {s.invoices?.count} • الصافي: {s.invoices?.net} {cur} • الخصومات: {s.invoices?.discountTotal} {cur}</div>
        <div><strong>صافي التحصيل:</strong> {s.collections?.net} {cur} (نقدي: {s.collections?.PAYMENT?.CASH}، محافظ: {s.collections?.PAYMENT?.WALLET})</div>
        <div><strong>النقدية:</strong> المتوقع {s.cash?.expected} {cur} • المعدود {s.cash?.counted} {cur} • الفرق {s.cash?.variance} {cur}</div>
        <div><strong>المصروفات النقدية:</strong> مصروفات {s.cash?.cashOutByCategory?.EXPENSE} • إيداع {s.cash?.cashOutByCategory?.DEPOSIT} • أخرى {s.cash?.cashOutByCategory?.OTHER}</div>
        {closing.note && <div><strong>ملاحظة الإقفال:</strong> {closing.note}</div>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 48, fontSize: 13 }}>
        <div>توقيع المحاسب: ______________________</div>
        <div>توقيع المدير: ______________________</div>
      </div>
    </div>
  );
}

export default function PrintDayClosingPage() {
  return (
    <Suspense fallback={<div style={{ padding: 20 }}>جارٍ التحميل...</div>}>
      <DayClosingPrintContent />
    </Suspense>
  );
}
