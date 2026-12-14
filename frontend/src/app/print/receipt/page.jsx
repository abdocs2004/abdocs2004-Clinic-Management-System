'use client';

import { Suspense, useEffect, useState } from 'react';
import { BRAND } from '@/lib/brand';
import { useSearchParams } from 'next/navigation';
import { api, requireRole } from '@/lib/api';
import { methodLabel } from '@/lib/payments';

function ReceiptPrintContent() {
  const searchParams = useSearchParams();
  const paymentId = searchParams.get('payment') || '';
  const [clinic, setClinic] = useState({ name: BRAND.name, phone: '', address: BRAND.address, currency: 'ج.م' });
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!requireRole('RECEPTIONIST', 'ACCOUNTANT', 'ADMIN') || !paymentId) return;
    Promise.all([api('/clinic/profile').catch(() => null), api(`/payments/${paymentId}`)])
      .then(([cl, pm]) => {
        if (cl) setClinic(cl);
        setPayment(pm);
      })
      .finally(() => setLoading(false));
  }, [paymentId]);

  if (loading) return <div style={{ padding: 16 }}>جارٍ التحميل...</div>;
  if (!payment) return <div style={{ padding: 16 }}>الإيصال غير موجود</div>;

  const cur = clinic.currency || 'ج.م';

  return (
    <div dir="rtl" style={{ width: '80mm', margin: '0 auto', padding: '4mm', background: '#fff', color: '#000', fontSize: 12 }}>
      <style>{`
        @page { size: 80mm auto; margin: 3mm; }
        @media print { .no-print { display: none !important; } }
      `}</style>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
        <button type="button" onClick={() => window.history.back()} className="btn btn-outline" style={{ fontSize: 11 }}>رجوع</button>
        <button type="button" onClick={() => window.print()} className="btn btn-primary" style={{ fontSize: 11 }}>طباعة</button>
      </div>
      <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: 6, marginBottom: 8 }}>
        <img src={BRAND.logo} alt="" style={{ height: 40, width: 'auto', display: 'block', marginBottom: 4, margin: "0 auto 4px" }} />
        <div style={{ fontWeight: 800, fontSize: 15 }}>{clinic.name}</div>
        {clinic.address && <div style={{ fontSize: 11 }}>{clinic.address}</div>}
        {clinic.phone && <div>{clinic.phone}</div>}
        <div style={{ fontWeight: 700, marginTop: 4 }}>{payment.type === 'REFUND' ? 'إيصال استرداد' : 'إيصال استلام نقدية'}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div><strong>رقم الإيصال:</strong> {payment.number}</div>
        <div><strong>التاريخ:</strong> {new Date(payment.createdAt).toLocaleString('ar-EG')}</div>
        <div><strong>المريض:</strong> {payment.patient?.fullName} ({payment.patient?.serialNumber})</div>
        <div><strong>الفاتورة:</strong> {payment.invoice?.number || '—'}</div>
        <div><strong>المبلغ:</strong> {payment.amount} {cur}</div>
        <div><strong>الطريقة:</strong> {methodLabel(payment.method, payment.walletProvider)}</div>
        <div><strong>المتبقي:</strong> {payment.invoice?.balance ?? 0} {cur}</div>
        <div><strong>الموظف:</strong> {payment.receivedBy?.name || '—'}</div>
      </div>
      {payment.receiptFooter && (
        <div style={{ textAlign: 'center', borderTop: '1px dashed #000', marginTop: 8, paddingTop: 6, fontSize: 11 }}>
          {payment.receiptFooter}
        </div>
      )}
    </div>
  );
}

export default function PrintReceiptPage() {
  return (
    <Suspense fallback={<div style={{ padding: 16 }}>جارٍ التحميل...</div>}>
      <ReceiptPrintContent />
    </Suspense>
  );
}
