'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import SurfacesPicker from './SurfacesPicker';

export default function PlanItemModal({
  patientId,
  visitId,
  procedures = [],
  initialFdi = null,
  initialProcedureId = '',
  editingItem = null,
  onSaved,
  onClose,
}) {
  const [procedureId, setProcedureId] = useState(editingItem?.procedure || initialProcedureId || '');
  const [fdi, setFdi] = useState(editingItem?.fdi ?? initialFdi ?? '');
  const [surfaces, setSurfaces] = useState(editingItem?.surfaces || []);
  const [quantity, setQuantity] = useState(editingItem?.quantity ?? 1);
  const [unitPrice, setUnitPrice] = useState(editingItem?.unitPrice ?? '');
  const [phase, setPhase] = useState(editingItem?.phase ?? 1);
  const [notes, setNotes] = useState(editingItem?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedProc = procedures.find((p) => p._id === procedureId);
  const isMouth = (editingItem?.scope || selectedProc?.scope) === 'MOUTH';

  const handleProcChange = (id) => {
    setProcedureId(id);
    const p = procedures.find((x) => x._id === id);
    if (p && p.defaultPrice != null && unitPrice === '') {
      setUnitPrice(p.defaultPrice);
    }
    if (p?.scope === 'MOUTH') {
      setFdi('');
      setSurfaces([]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingItem) {
        const body = {
          quantity: Number(quantity),
          unitPrice: Number(unitPrice || 0),
          phase: Number(phase),
          notes: notes.trim() || null,
          ...(isMouth ? {} : { surfaces }),
          ...(editingItem.status === 'PLANNED' && procedureId ? { procedureId } : {}),
        };
        await api(`/patients/${patientId}/dental/plan/${editingItem._id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      } else {
        const body = {
          visitId: visitId || undefined,
          procedureId: procedureId || undefined,
          scope: isMouth ? 'MOUTH' : 'TOOTH',
          ...(isMouth ? {} : { fdi: Number(fdi), surfaces }),
          quantity: Number(quantity),
          unitPrice: unitPrice === '' ? undefined : Number(unitPrice),
          phase: Number(phase),
          notes: notes.trim() || undefined,
        };
        await api(`/patients/${patientId}/dental/plan`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'تعذر حفظ بند الخطة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 480, width: '100%' }}>
        <h3 style={{ marginTop: 0 }}>{editingItem ? 'تعديل بند الخطة' : 'إضافة بند لخطة العلاج'}</h3>
        {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(!editingItem || editingItem.status === 'PLANNED') && (
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الإجراء</label>
              <select className="input" required value={procedureId} onChange={(e) => handleProcChange(e.target.value)}>
                <option value="">— اختر الإجراء —</option>
                {procedures.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.nameAr} {p.scope === 'MOUTH' ? '(الفم كله)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!isMouth && !editingItem && (
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>رقم السن (FDI)</label>
              <input type="number" className="input" required value={fdi} onChange={(e) => setFdi(e.target.value)} placeholder="مثال: 36" />
            </div>
          )}

          {!isMouth && <SurfacesPicker value={surfaces} onChange={setSurfaces} />}

          <div className="responsive-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>المرحلة (1-5)</label>
              <input type="number" className="input" min={1} max={5} value={phase} onChange={(e) => setPhase(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>الكمية</label>
              <input type="number" className="input" min={1} max={99} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>سعر الوحدة</label>
              <input type="number" className="input" min={0} step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, marginBottom: 4 }}>ملاحظات</label>
            <input type="text" className="input" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" onClick={onClose} className="btn btn-outline">إلغاء</button>
            <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'جارٍ الحفظ...' : 'حفظ'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
