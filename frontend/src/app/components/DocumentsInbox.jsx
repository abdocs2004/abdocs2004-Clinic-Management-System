'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, openPdf } from '../../lib/api';
import { useLiveRefresh } from './useLiveRefresh';

export const DOC_TYPE_LABELS = {
  INVOICE: 'فاتورة',
  REPORT: 'تقرير طبي',
  PRESCRIPTION: 'وصفة طبية',
  RADIOLOGY: 'نتيجة أشعة',
  LAB: 'نتيجة مختبر'
};

/** Reception print inbox: reports, prescriptions and results waiting to be printed. */
export default function DocumentsInbox() {
  const [items, setItems] = useState([]);
  const [printed, setPrinted] = useState('false');
  const [docType, setDocType] = useState('');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (printed !== 'all') qs.set('printed', printed);
      if (docType) qs.set('docType', docType);
      if (q.trim()) qs.set('q', q.trim());
      setItems(await api(`/documents?${qs}`));
      setError('');
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [printed, docType, q]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useLiveRefresh(['documents.changed'], load);

  const act = async (doc, print) => {
    setError('');
    try {
      await openPdf(`/documents/${doc.id}/file`);
      if (print) {
        await api(`/documents/${doc.id}/printed`, { method: 'POST' });
        load();
      }
    } catch (e) { setError(e.message); }
  };

  return (
    <div className="card">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <h2>صندوق الطباعة</h2>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>تحديث</button>
      </div>
      <div className="grid-auto" style={{ marginTop: 10 }}>
        <select value={printed} onChange={(e) => setPrinted(e.target.value)}>
          <option value="false">بانتظار الطباعة</option>
          <option value="true">تمت طباعتها</option>
          <option value="all">الكل</option>
        </select>
        <select value={docType} onChange={(e) => setDocType(e.target.value)}>
          <option value="">كل الأنواع</option>
          {Object.entries(DOC_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="text" placeholder="بحث باسم المريض أو رقمه" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="table">
          <thead>
            <tr><th>النوع</th><th>المريض</th><th>الطبيب</th><th>الوقت</th><th>الحالة</th><th></th></tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr><td colSpan={6} style={{ textAlign: 'center', color: '#666', padding: 20 }}>{loading ? 'جارٍ التحميل…' : 'لا توجد مستندات'}</td></tr>
            )}
            {items.map((d) => (
              <tr key={d.id}>
                <td>{DOC_TYPE_LABELS[d.docType] || d.docType}</td>
                <td>{d.patient?.fullName} <span className="muted">{d.patient?.serialNumber}</span></td>
                <td>{d.doctor?.name ? `د. ${d.doctor.name}` : '—'}</td>
                <td>{d.createdAt ? new Date(d.createdAt).toLocaleString('ar-EG') : '—'}</td>
                <td>{d.printedAt ? <span className="badge badge-ok">طُبع</span> : <span className="badge badge-urgent">بانتظار الطباعة</span>}</td>
                <td>
                  <div className="row-wrap">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => act(d, true)}>فتح وطباعة</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => act(d, false)}>عرض</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
