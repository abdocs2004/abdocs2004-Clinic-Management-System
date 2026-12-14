'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, can, getUser, openPdf } from '@/lib/api';
import PaymentForm, { emptyPart, toPayload } from '../../../components/PaymentForm';

export default function InvoiceModal({ visit, invoiceId, onClose, onChanged }) {
  const [invoice, setInvoice] = useState(null);
  const [services, setServices] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add line
  const [selectedSvcId, setSelectedSvcId] = useState('');
  const [qty, setQty] = useState(1);

  // Discount
  const [discType, setDiscType] = useState('PERCENT');
  const [discVal, setDiscVal] = useState('');
  const [discReason, setDiscReason] = useState('');

  // Payment
  const [payParts, setPayParts] = useState([emptyPart()]);
  const [lastPaymentId, setLastPaymentId] = useState(null);

  const user = getUser();
  const isDental = visit?.specialty?.uiProfile === 'DENTAL';

  const loadOrCreate = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [invList, svcs] = await Promise.all([
        invoiceId ? Promise.resolve([]) : api(`/invoices?visitId=${visit._id}`),
        api('/services'),
      ]);
      setServices(Array.isArray(svcs) ? svcs : []);
      const list = Array.isArray(invList) ? invList : invList?.data || [];
      // فاتورة الكشف منفصلة عن فواتير طلبات المعمل/الأشعة؛ invoiceId يفتح فاتورة محددة
      const isMedical = (i) => (i.lines || []).some((l) => l.source?.type === 'MEDICAL_ORDER_ITEM');
      const active = invoiceId ? { _id: invoiceId } : list.find((i) => i.status !== 'VOID' && !isMedical(i));
      if (active) {
        const full = await api(`/invoices/${active._id}`);
        setInvoice(full);
        setPayParts([emptyPart(full.balance || '')]);
      } else {
        const created = await api(`/invoices/for-visit/${visit._id}`, { method: 'POST' });
        const inv = created?.data || created;
        if (created?.meta?.warnings) setWarnings(created.meta.warnings);
        const full = await api(`/invoices/${inv._id}`);
        setInvoice(full);
        setPayParts([emptyPart(full.balance || '')]);
      }
    } catch (e) {
      setError(e.message || 'تعذر فتح الفاتورة');
    } finally {
      setLoading(false);
    }
  }, [visit._id, invoiceId]);

  useEffect(() => { loadOrCreate(); }, [loadOrCreate]);

  const reloadInvoice = async (id) => {
    const full = await api(`/invoices/${id}`);
    setInvoice(full);
    setPayParts([emptyPart(full.balance || '')]);
    onChanged?.();
  };

  const handleAddLine = async (e) => {
    e.preventDefault();
    if (!selectedSvcId) return;
    setError('');
    try {
      await api(`/invoices/${invoice._id}/lines`, {
        method: 'POST',
        body: JSON.stringify({ serviceId: selectedSvcId, quantity: Number(qty || 1) }),
      });
      setSelectedSvcId('');
      setQty(1);
      await reloadInvoice(invoice._id);
    } catch (err) { setError(err.message); }
  };

  const handlePullDental = async () => {
    setError('');
    try {
      await api(`/invoices/${invoice._id}/pull-dental`, { method: 'POST', body: JSON.stringify({ visitId: visit._id }) });
      await reloadInvoice(invoice._id);
    } catch (err) { setError(err.message); }
  };

  const handleDiscount = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api(`/invoices/${invoice._id}/discount`, {
        method: 'PUT',
        body: JSON.stringify({ type: discType, value: Number(discVal || 0), reason: discReason.trim() }),
      });
      await reloadInvoice(invoice._id);
    } catch (err) { setError(err.message); }
  };

  const handleIssue = async () => {
    setError('');
    try {
      await api(`/invoices/${invoice._id}/issue`, { method: 'POST' });
      await reloadInvoice(invoice._id);
    } catch (err) { setError(err.message); }
  };

  const handlePay = async (e) => {
    e.preventDefault();
    setError('');
    const paid = payParts.reduce((s, p) => s + Math.round((Number(p.amount) || 0) * 100), 0);
    if (payParts.some((p) => !(Number(p.amount) > 0) || (p.method === 'WALLET' && !p.walletProvider))) {
      setError('أدخل المبلغ واختر المحفظة لكل مصدر دفع'); return;
    }
    if (paid > Math.round(invoice.balance * 100)) { setError('المبلغ أكبر من المتبقي على الفاتورة'); return; }
    try {
      const res = await api(`/invoices/${invoice._id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ payments: toPayload(payParts) }),
      });
      const list = res?.payments || res?.data?.payments;
      const p = list?.[list.length - 1] || res?.payment || res?.data?.payment;
      if (p?._id) setLastPaymentId(p._id);
      await reloadInvoice(invoice._id);
    } catch (err) { setError(err.message); }
  };

  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 760, width: '100%', maxHeight: '90vh', overflowY: 'auto' }} dir="rtl">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>
            الفاتورة {invoice?.number ? `(${invoice.number})` : '(مسودة)'} — {visit.patient?.fullName}
          </h3>
          <button type="button" onClick={onClose} className="btn btn-outline" style={{ padding: '4px 10px' }}>إغلاق</button>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}
        {warnings.map((w, i) => (
          <div key={i} className="alert" style={{ background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', marginBottom: 8, fontSize: 12 }}>{w}</div>
        ))}

        {loading || !invoice ? (
          <p>جارٍ التحميل...</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <table className="table" style={{ fontSize: 13 }}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>الوصف</th>
                  <th>الكمية</th>
                  <th>السعر</th>
                  <th>الصافي</th>
                </tr>
              </thead>
              <tbody>
                {(invoice.lines || []).map((l) => (
                  <tr key={l._id}>
                    <td>{l.lineNo}</td>
                    <td>{l.description}</td>
                    <td>{l.quantity}</td>
                    <td>{l.unitPrice}</td>
                    <td>{l.net}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {(invoice.status === 'DRAFT' || (invoice.status === 'ISSUED' && invoice.paidTotal === 0)) && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <form onSubmit={handleAddLine} style={{ display: 'flex', gap: 6, flex: 1 }}>
                  <select className="input" value={selectedSvcId} onChange={(e) => setSelectedSvcId(e.target.value)}>
                    <option value="">— إضافة خدمة من الكتالوج —</option>
                    {services.map((s) => (
                      <option key={s._id} value={s._id}>{s.nameAr} ({s.defaultPrice})</option>
                    ))}
                  </select>
                  <input type="number" className="input" style={{ width: 70 }} min={1} max={99} value={qty} onChange={(e) => setQty(e.target.value)} />
                  <button type="submit" className="btn btn-outline">إضافة</button>
                </form>
                {isDental && (
                  <button type="button" onClick={handlePullDental} className="btn btn-outline" style={{ fontSize: 12 }}>
                    سحب إجراءات الأسنان
                  </button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', background: '#f8fafc', padding: 10, borderRadius: 8, fontSize: 14 }}>
              <div>الفرعي: <strong>{invoice.subtotal}</strong></div>
              <div>الخصم: <strong>{invoice.discountTotal}</strong></div>
              <div>الإجمالي: <strong>{invoice.total}</strong></div>
              <div>المدفوع: <strong>{invoice.paidTotal}</strong></div>
              <div style={{ color: invoice.balance > 0 ? '#dc2626' : '#166534' }}>المتبقي: <strong>{invoice.balance}</strong></div>
            </div>

            {invoice.status === 'DRAFT' && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <form onSubmit={handleDiscount} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <select className="input" style={{ width: 90 }} value={discType} onChange={(e) => setDiscType(e.target.value)}>
                    <option value="PERCENT">%</option>
                    <option value="AMOUNT">مبلغ</option>
                  </select>
                  <input type="number" className="input" style={{ width: 80 }} min={0} placeholder="خصم" value={discVal} onChange={(e) => setDiscVal(e.target.value)} />
                  <input type="text" className="input" style={{ width: 150 }} placeholder="سبب الخصم" value={discReason} onChange={(e) => setDiscReason(e.target.value)} />
                  <button type="submit" className="btn btn-outline">تطبيق</button>
                </form>
                <button type="button" onClick={handleIssue} className="btn btn-primary">إصدار الفاتورة</button>
              </div>
            )}

            {invoice.status === 'ISSUED' && invoice.balance > 0 && (
              <form onSubmit={handlePay} style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
                <PaymentForm total={invoice.balance} parts={payParts} onChange={setPayParts} />
                <button type="submit" className="btn btn-primary" style={{ marginTop: 10 }}>تسجيل الدفع</button>
              </form>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              {lastPaymentId && (
                <a href={`/print/receipt?payment=${lastPaymentId}`} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ textDecoration: 'none', fontSize: 12 }}>
                  طباعة الإيصال ↗
                </a>
              )}
              {invoice.status !== 'DRAFT' && (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => openPdf(`/invoices/${invoice._id}/pdf`).catch((x) => setError(x.message))}>
                  فاتورة PDF
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
