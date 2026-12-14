'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { useLiveRefresh } from '../../components/useLiveRefresh';

const DEPT = { LAB: 'معمل', RADIOLOGY: 'أشعة' };
const CONTRAST = { NONE: 'بدون صبغة', WITH: 'بصبغة', WITHOUT: 'بدون صبغة', BOTH: 'بصبغة وبدونها' };
const money = (n) => Number(n || 0).toFixed(2);

/** طلبات الخدمات الطبية (معمل/أشعة) بانتظار الدفع: الأسعار من قاعدة البيانات، وفاتورة واحدة لكل أمر. */
export default function PendingServicePayments({ onOpenInvoice, onCount }) {
  const [orders, setOrders] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => api('/medical-orders/pending-payment').then((d) => { setOrders(d); onCount?.(d.length); setError(''); }).catch((e) => setError(e.message)), [onCount]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(['medicalOrders.changed', 'billing.changed'], load);

  const openInvoice = async (order) => {
    if (busyId) return; // منع الضغط المتكرر
    setBusyId(order._id); setError('');
    try {
      let invoiceId = order.invoice?._id;
      if (!invoiceId) invoiceId = (await api(`/medical-orders/${order._id}/invoice`, { method: 'POST' }))._id;
      onOpenInvoice(order, invoiceId);
      load();
    } catch (e) { setError(e.message); } finally { setBusyId(''); }
  };

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {orders === null ? <p style={{ textAlign: 'center', padding: 20 }}>جارٍ التحميل…</p> : orders.length === 0 ? (
        <div className="card"><p style={{ textAlign: 'center', color: '#666', padding: 20 }}>لا توجد طلبات خدمات بانتظار الدفع</p></div>
      ) : orders.map((o) => (
        <div key={o._id} className="card" style={{ margin: '10px 0', borderRight: `4px solid ${o.priority ? '#dc3545' : '#ffc107'}` }}>
          <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h3>{o.patient?.fullName} {o.priority && <span className="badge badge-urgent">عاجل</span>}</h3>
              <p>الرقم الطبي: {o.patient?.serialNumber} | الزيارة رقم: {o.visit?.queueNumber ?? '—'} | د. {o.doctor?.name}</p>
              <div style={{ marginTop: 6 }}>
                {o.items.map((i) => (
                  <div key={i._id} className="row-wrap" style={{ justifyContent: 'space-between', gap: 8, padding: '3px 0', borderBottom: '1px dashed #eee' }}>
                    <span><span className="badge">{DEPT[i.department]}</span> {i.serviceName} <span className="muted">({i.serviceCode})</span>
                      {i.department === 'RADIOLOGY' && (i.options?.bodyPart || i.options?.contrast) ? <span className="muted"> — {[i.options.bodyPart, i.options.contrast ? CONTRAST[i.options.contrast] : ''].filter(Boolean).join(' | ')}</span> : null}
                    </span>
                    <b>{money(i.price)}</b>
                  </div>
                ))}
              </div>
              <p style={{ marginTop: 8 }}><b>الإجمالي: {money(o.total)}</b>{o.invoice && <span className="muted"> — فاتورة {o.invoice.number} (المتبقي {money(o.invoice.balance)})</span>}</p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" disabled={busyId === o._id} onClick={() => openInvoice(o)}>
              {busyId === o._id ? 'جارٍ…' : o.invoice ? 'فتح الفاتورة والدفع' : 'إصدار الفاتورة'}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
