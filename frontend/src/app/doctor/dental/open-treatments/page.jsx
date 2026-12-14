'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, requireRole } from '@/lib/api';

export default function OpenTreatmentsPage() {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0 });
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const res = await api(`/dental/open-treatments?page=${page}&limit=20&overdueOnly=${overdueOnly}`);
      const list = Array.isArray(res) ? res : res?.data || [];
      setItems(list);
      if (res?.meta) setMeta(res.meta);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [overdueOnly]);

  useEffect(() => {
    if (requireRole('DOCTOR', 'ADMIN')) load(1);
  }, [load]);

  return (
    <div className="container" dir="rtl">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>العلاجات المفتوحة</h1>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14 }}>
          <input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} />
          المتأخرة فقط
        </label>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

      <div className="card">
        {loading ? (
          <p>جارٍ التحميل...</p>
        ) : items.length === 0 ? (
          <p style={{ color: '#94a3b8' }}>لا توجد علاجات مفتوحة.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>المريض</th>
                <th>السن</th>
                <th>الإجراء</th>
                <th>الجلسة</th>
                <th>آخر جلسة</th>
                <th>منذ</th>
                <th>المقترح</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.entryId}>
                  <td>
                    <div>{it.patient?.fullName}</div>
                    <div style={{ fontSize: 11, color: '#64748b' }}>{it.patient?.serialNumber}</div>
                  </td>
                  <td><strong>{it.fdi}</strong></td>
                  <td>{it.procedureName}</td>
                  <td>{it.sessionNo}</td>
                  <td>{new Date(it.lastSessionAt).toLocaleDateString('ar-EG')}</td>
                  <td>{it.daysSince} يوم</td>
                  <td>{it.nextSessionSuggestedAt ? new Date(it.nextSessionSuggestedAt).toLocaleDateString('ar-EG') : '—'}</td>
                  <td>
                    {it.overdue ? (
                      <span className="badge" style={{ background: '#fee2e2', color: '#991b1b' }}>متأخر</span>
                    ) : (
                      <span className="badge" style={{ background: '#fef3c7', color: '#92400e' }}>جارٍ</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {meta.total > meta.limit && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 14 }}>
            <button type="button" disabled={meta.page <= 1} onClick={() => load(meta.page - 1)} className="btn btn-outline">السابق</button>
            <span style={{ padding: '6px 12px', fontSize: 13 }}>صفحة {meta.page}</span>
            <button type="button" disabled={meta.page * meta.limit >= meta.total} onClick={() => load(meta.page + 1)} className="btn btn-outline">التالي</button>
          </div>
        )}
      </div>
    </div>
  );
}
