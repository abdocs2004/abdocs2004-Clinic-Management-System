'use client';

import { Suspense, useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { useSearchParams } from 'next/navigation';
import { api, requireRole } from '@/lib/api';

function ShiftPrintContent() {
  const searchParams = useSearchParams();
  const shiftId = searchParams.get('shift') || '';
  const [clinic, setClinic] = useState({ name: BRAND.name, currency: 'ج.م' });
  const [shift, setShift] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!requireRole('ACCOUNTANT', 'ADMIN') || !shiftId) return;
    Promise.all([api('/clinic/profile').catch(() => null), api(`/shifts/${shiftId}/details`)])
      .then(([cl, sh]) => {
        if (cl) setClinic(cl);
        setShift(sh);
      })
      .finally(() => setLoading(false));
  }, [shiftId]);

  if (loading) return <div style={{ padding: 20 }}>جارٍ التحميل...</div>;
  if (!shift) return <div style={{ padding: 20 }}>الوردية غير موجودة</div>;

  const cur = clinic.currency || 'ج.م';

  return (
    <div dir="rtl" style={{ maxWidth: 700, margin: '0 auto', padding: 20, background: '#fff', color: '#0f172a' }}>
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print { .no-print { display: none !important; } }
      `}</style>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
        <button type="button" onClick={() => window.history.back()} className="btn btn-outline">رجوع</button>
        <button type="button" onClick={() => window.print()} className="btn btn-primary">طباعة</button>
      </div>
      <img src={BRAND.logo} alt="" style={{ height: 56, width: 'auto', display: 'block', marginBottom: 4 }} />
      <h2 style={{ marginTop: 0 }}>{clinic.name} — ورقة تسليم درج الموظف</h2>
      <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div><strong>الموظف:</strong> {shift.employeeName || shift.cashier?.name}</div>
        <div><strong>الفتح:</strong> {new Date(shift.openedAt).toLocaleString('ar-EG')} • <strong>الإغلاق:</strong> {shift.closedAt ? new Date(shift.closedAt).toLocaleString('ar-EG') : 'مفتوحة'}</div>
        <div><strong>الرصيد الافتتاحي:</strong> {shift.summary?.openingFloat} {cur}</div>
        <div><strong>نقدي مدفوع:</strong> {shift.summary?.cashPayments} {cur} • <strong>مسترد نقدي:</strong> {shift.summary?.cashRefunds} {cur}</div>
        <div><strong>دخل نقدي:</strong> {shift.summary?.cashIn} {cur} • <strong>صرف نقدي:</strong> {shift.summary?.cashOut} {cur}</div>
        <div><strong>المتوقع:</strong> {shift.summary?.expectedCash} {cur} • <strong>المعدود:</strong> {shift.countedCash ?? '—'} {cur} • <strong>الفرق:</strong> {shift.variance ?? '—'} {cur}</div>
        <div><strong>محافظ إلكترونية:</strong> {shift.summary?.walletTotal} {cur} • <strong>إجمالي المحصّل:</strong> {shift.summary?.totalCollected} {cur}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 48, fontSize: 13 }}>
        <div>توقيع الموظف: ______________________</div>
        <div>توقيع المستلم: ______________________</div>
      </div>
    </div>
  );
}

export default function PrintShiftPage() {
  return (
    <Suspense fallback={<div style={{ padding: 20 }}>جارٍ التحميل...</div>}>
      <ShiftPrintContent />
    </Suspense>
  );
}
