'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import PlanItemModal from './PlanItemModal';

const STATUS_LABELS = {
  PLANNED: 'مخطط',
  IN_PROGRESS: 'جارٍ',
  DONE: 'منفذ',
  CANCELLED: 'ملغى',
};

export default function TreatmentPlanPanel({
  patientId,
  visitId,
  procedures = [],
  readOnly = false,
  onExecuteItem,
  onPlanChanged,
}) {
  const [plan, setPlan] = useState({ items: [], totals: { total: 0, doneTotal: 0, remainingTotal: 0 } });
  const [currency, setCurrency] = useState('ج.م');
  const [loading, setLoading] = useState(true);
  const [modalState, setModalState] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [pl, prof] = await Promise.all([
        api(`/patients/${patientId}/dental/plan`),
        api('/clinic/profile').catch(() => null),
      ]);
      setPlan(pl || { items: [], totals: { total: 0, doneTotal: 0, remainingTotal: 0 } });
      if (prof?.currency) setCurrency(prof.currency);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCancel = async () => {
    if (!cancelTarget || cancelReason.trim().length < 3) return;
    const id = cancelTarget._id;
    setCancelTarget(null);
    try {
      await api(`/patients/${patientId}/dental/plan/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      setCancelReason('');
      await load();
      onPlanChanged?.();
    } catch (e) {
      setError(e.message);
    }
  };

  if (loading) return <p>جارٍ تحميل خطة العلاج...</p>;

  const phases = [1, 2, 3, 4, 5].filter((ph) => plan.items.some((it) => (it.phase || 1) === ph));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {error && <div className="alert alert-error">{error}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 14, fontSize: 13 }}>
          <span>الإجمالي: <strong>{plan.totals?.total ?? 0} {currency}</strong></span>
          <span style={{ color: '#166534' }}>المنفذ: <strong>{plan.totals?.doneTotal ?? 0} {currency}</strong></span>
          <span style={{ color: '#b45309' }}>المتبقي: <strong>{plan.totals?.remainingTotal ?? 0} {currency}</strong></span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {!readOnly && (
            <button type="button" onClick={() => setModalState({})} className="btn btn-primary" style={{ fontSize: 12 }}>
              + إضافة بند
            </button>
          )}
          <a
            href={`/print/treatment-plan?patient=${patientId}`}
            target="_blank"
            rel="noreferrer"
            className="btn btn-outline"
            style={{ textDecoration: 'none', fontSize: 12 }}
          >
            طباعة خطة العلاج
          </a>
        </div>
      </div>

      {plan.items.length === 0 ? (
        <p style={{ color: '#94a3b8', fontSize: 13 }}>لا توجد بنود في خطة العلاج بعد.</p>
      ) : (
        phases.map((ph) => (
          <div key={ph} className="card" style={{ padding: 12 }}>
            <h4 style={{ margin: '0 0 8px 0', fontSize: 14 }}>المرحلة {ph}</h4>
            <table className="table">
              <thead>
                <tr>
                  <th>السن</th>
                  <th>الإجراء</th>
                  <th>الأسطح</th>
                  <th>الكمية</th>
                  <th>السعر</th>
                  <th>الإجمالي</th>
                  <th>الحالة</th>
                  {!readOnly && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {plan.items
                  .filter((it) => (it.phase || 1) === ph)
                  .map((it) => (
                    <tr key={it._id}>
                      <td>{it.scope === 'MOUTH' ? 'الفم كله' : it.fdi}</td>
                      <td>{it.procedureName}</td>
                      <td>{it.surfaces?.length ? it.surfaces.join('-') : '—'}</td>
                      <td>{it.quantity}</td>
                      <td>{it.unitPrice} {currency}</td>
                      <td>{(it.quantity || 1) * (it.unitPrice || 0)} {currency}</td>
                      <td>
                        <span className="badge">{STATUS_LABELS[it.status] || it.status}</span>
                      </td>
                      {!readOnly && (
                        <td style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {(it.status === 'PLANNED' || it.status === 'IN_PROGRESS') && onExecuteItem && (
                            <button type="button" onClick={() => onExecuteItem(it)} className="btn btn-primary" style={{ padding: '2px 8px', fontSize: 11 }}>
                              تنفيذ
                            </button>
                          )}
                          {(it.status === 'PLANNED' || it.status === 'IN_PROGRESS') && (
                            <>
                              <button type="button" onClick={() => setModalState({ editingItem: it })} className="btn btn-outline" style={{ padding: '2px 8px', fontSize: 11 }}>
                                تعديل
                              </button>
                              <button type="button" onClick={() => setCancelTarget(it)} className="btn btn-outline" style={{ color: '#dc2626', borderColor: '#fca5a5', padding: '2px 8px', fontSize: 11 }}>
                                إلغاء
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ))
      )}

      {modalState && (
        <PlanItemModal
          patientId={patientId}
          visitId={visitId}
          procedures={procedures}
          editingItem={modalState.editingItem || null}
          onSaved={() => { load(); onPlanChanged?.(); }}
          onClose={() => setModalState(null)}
        />
      )}

      {cancelTarget && (
        <div className="modal-overlay">
          <div className="card" style={{ maxWidth: 400, width: '100%' }}>
            <h3 style={{ marginTop: 0 }}>إلغاء بند الخطة</h3>
            <input
              type="text"
              className="input"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="سبب الإلغاء (3 أحرف على الأقل)"
              style={{ marginBottom: 12 }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setCancelTarget(null)} className="btn btn-outline">تراجع</button>
              <button type="button" disabled={cancelReason.trim().length < 3} onClick={handleCancel} className="btn btn-primary" style={{ background: '#dc2626', borderColor: '#dc2626' }}>
                تأكيد الإلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
