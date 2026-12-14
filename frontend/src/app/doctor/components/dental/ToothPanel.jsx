'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import SurfacesPicker from './SurfacesPicker';
import PlanItemModal from './PlanItemModal';
import {
  dentitionOfFdi,
  FINDING_LABELS,
  STATUS_LABELS_AR,
  toothLabelAr,
} from '../../../components/dental/teethData';

export default function ToothPanel({
  fdi,
  patientId,
  visitId,
  toothState,
  procedures = [],
  prefillPlanItem = null,
  onSaved,
  onClose,
}) {
  const [complaint, setComplaint] = useState('');
  const [findings, setFindings] = useState([]);
  const [surfaces, setSurfaces] = useState([]);
  const [procedureId, setProcedureId] = useState('');
  const [customProcedure, setCustomProcedure] = useState('');
  const [needsMoreSessions, setNeedsMoreSessions] = useState(false);
  const [nextSessionDays, setNextSessionDays] = useState('');
  const [isLastSession, setIsLastSession] = useState(false);
  const [openAction, setOpenAction] = useState('continue'); // 'continue' | 'abandon'
  const [planItemId, setPlanItemId] = useState(null);
  const [notes, setNotes] = useState('');
  const [history, setHistory] = useState([]);
  const [toothAttachments, setToothAttachments] = useState([]);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const dentition = dentitionOfFdi(fdi);
  const filteredProcs = procedures.filter((p) => (p.scope || 'TOOTH') === 'TOOTH' && (p.dentition === 'BOTH' || p.dentition === dentition));

  // Find open treatment from history
  const openEntry = (() => {
    const continuedSet = new Set(history.filter((h) => h.continuesEntry).map((h) => String(h.continuesEntry)));
    return history.find((h) => h.procedureName && h.needsMoreSessions && !h.abandonedAt && !continuedSet.has(String(h._id))) || null;
  })();

  useEffect(() => {
    let active = true;
    setError('');
    setComplaint('');
    setFindings([]);
    setSurfaces(prefillPlanItem?.surfaces || []);
    setProcedureId(prefillPlanItem?.procedure || '');
    setCustomProcedure('');
    setNeedsMoreSessions(false);
    setNextSessionDays('');
    setIsLastSession(false);
    setOpenAction('continue');
    setPlanItemId(prefillPlanItem?._id || null);
    setNotes('');
    Promise.all([
      api(`/patients/${patientId}/dental/teeth/${fdi}/history`),
      api(`/patients/${patientId}/attachments?fdi=${fdi}`).catch(() => []),
    ])
      .then(([histRes, attRes]) => {
        if (active) {
          setHistory(Array.isArray(histRes) ? histRes : []);
          setToothAttachments(Array.isArray(attRes) ? attRes : []);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [fdi, patientId, prefillPlanItem]);

  const toggleFinding = (key) => {
    setFindings((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        fdi,
        surfaces,
        complaint: complaint.trim() || undefined,
        findings,
        notes: notes.trim() || undefined,
        ...(planItemId ? { planItemId } : {}),
      };

      if (openEntry && openAction === 'continue') {
        payload.continuesEntryId = openEntry._id;
        payload.needsMoreSessions = !isLastSession;
        if (!isLastSession && nextSessionDays) payload.nextSessionDays = Number(nextSessionDays);
        if (procedureId && procedureId !== 'OTHER') payload.procedureId = procedureId;
      } else {
        if (openEntry && openAction === 'abandon') {
          payload.abandonOpen = true;
        }
        if (procedureId === 'OTHER') {
          payload.procedureName = customProcedure.trim() || undefined;
        } else if (procedureId) {
          payload.procedureId = procedureId;
        }
        payload.needsMoreSessions = needsMoreSessions;
        if (needsMoreSessions && nextSessionDays) payload.nextSessionDays = Number(nextSessionDays);
      }

      await api(`/visits/${visitId}/dental-entries`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const hist = await api(`/patients/${patientId}/dental/teeth/${fdi}/history`);
      setHistory(Array.isArray(hist) ? hist : []);
      setComplaint('');
      setFindings([]);
      setProcedureId('');
      setCustomProcedure('');
      setNotes('');
      onSaved?.();
    } catch (err) {
      setError(err.message || 'تعذر حفظ سجل السن');
    } finally {
      setSaving(false);
    }
  };

  const statusLabel = STATUS_LABELS_AR[toothState?.status || 'HEALTHY'] || 'سليم';

  return (
    <div className="card" style={{ border: '1px solid #cbd5e1', background: '#fff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16 }}>{toothLabelAr(fdi)}</h3>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            الحالة الحالية: <strong>{statusLabel}</strong>
          </div>
        </div>
        <button type="button" onClick={onClose} className="btn btn-outline" style={{ padding: '4px 10px', fontSize: 12 }}>
          إغلاق
        </button>
      </div>

      {error && <div className="alert alert-error" style={{ marginBottom: 10 }}>{error}</div>}

      {openEntry && (
        <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 13 }}>
          <div style={{ fontWeight: 700, color: '#9a3412', marginBottom: 6 }}>
            علاج جارٍ: {openEntry.procedureName} — الجلسة {openEntry.sessionNo || 1}
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="radio" checked={openAction === 'continue'} onChange={() => setOpenAction('continue')} />
              هذه جلسة متابعة (الجلسة {(openEntry.sessionNo || 1) + 1})
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="radio" checked={openAction === 'abandon'} onChange={() => setOpenAction('abandon')} />
              بدء علاج جديد وترك السابق
            </label>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>الشكوى والنتائج</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
            {Object.entries(FINDING_LABELS).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => toggleFinding(k)}
                className={`btn ${findings.includes(k) ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '3px 9px', fontSize: 12 }}
              >
                {lbl}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="input"
            maxLength={500}
            value={complaint}
            onChange={(e) => setComplaint(e.target.value)}
            placeholder="تفاصيل الشكوى (اختياري)..."
          />
        </div>

        {(!openEntry || openAction === 'abandon') && (
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>الإجراء</label>
            <select className="input" value={procedureId} onChange={(e) => setProcedureId(e.target.value)}>
              <option value="">— شكوى فقط بدون إجراء —</option>
              {filteredProcs.map((p) => (
                <option key={p._id} value={p._id}>{p.nameAr}</option>
              ))}
              <option value="OTHER">أخرى (نص حر)</option>
            </select>
            {procedureId === 'OTHER' && (
              <input
                type="text"
                className="input"
                maxLength={80}
                value={customProcedure}
                onChange={(e) => setCustomProcedure(e.target.value)}
                placeholder="اكتب اسم الإجراء..."
                style={{ marginTop: 6 }}
              />
            )}
          </div>
        )}

        <SurfacesPicker value={surfaces} onChange={setSurfaces} />

        {openEntry && openAction === 'continue' ? (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={isLastSession} onChange={(e) => setIsLastSession(e.target.checked)} />
            هذه آخر جلسة (إنهاء العلاج)
          </label>
        ) : (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={needsMoreSessions} onChange={(e) => setNeedsMoreSessions(e.target.checked)} />
            الجلسة الأولى — تحتاج جلسات أخرى
          </label>
        )}

        {((openEntry && openAction === 'continue' && !isLastSession) || (!openEntry && needsMoreSessions) || (openEntry && openAction === 'abandon' && needsMoreSessions)) && (
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>الجلسة القادمة بعد (أيام: 1-180)</label>
            <input
              type="number"
              className="input"
              min={1}
              max={180}
              value={nextSessionDays}
              onChange={(e) => setNextSessionDays(e.target.value)}
              placeholder="اختياري (مثال: 7)"
            />
          </div>
        )}

        <div>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>ملاحظات</label>
          <input
            type="text"
            className="input"
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات إضافية..."
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? 'جارٍ الحفظ...' : 'حفظ سجل السن'}
          </button>
          <button type="button" onClick={() => setPlanModalOpen(true)} className="btn btn-outline">
            أضف للخطة
          </button>
        </div>
      </form>

      {toothAttachments.length > 0 && (
        <div style={{ marginTop: 12, borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>مرفقات السن ({toothAttachments.length})</div>
          {toothAttachments.map((att) => (
            <div key={att._id} style={{ fontSize: 12, color: '#475569' }}>• {att.title}</div>
          ))}
        </div>
      )}

      {planModalOpen && (
        <PlanItemModal
          patientId={patientId}
          visitId={visitId}
          procedures={procedures}
          initialFdi={fdi}
          initialProcedureId={procedureId && procedureId !== 'OTHER' ? procedureId : ''}
          onSaved={() => onSaved?.()}
          onClose={() => setPlanModalOpen(false)}
        />
      )}

      {history.length > 0 && (
        <div style={{ marginTop: 14, borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>سجل السن ({history.length})</div>
          <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {history.map((h) => (
              <div key={h._id} style={{ fontSize: 12, background: '#f8fafc', padding: 8, borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <div style={{ fontWeight: 600 }}>
                  {h.procedureName || 'شكوى'} {h.sessionNo > 1 ? `(الجلسة ${h.sessionNo})` : ''}
                </div>
                {h.complaint && <div style={{ color: '#475569' }}>{h.complaint}</div>}
                <div style={{ color: '#94a3b8', fontSize: 11, marginTop: 2 }}>
                  {new Date(h.createdAt).toLocaleDateString('ar-EG')} • {h.doctor?.name || 'طبيب'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
