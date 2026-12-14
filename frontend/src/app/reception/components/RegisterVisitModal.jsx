'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, getDoctorsLoad, openPdf } from '../../../lib/api';
import { money } from '../../../lib/payments';
import WalkInServicePicker, { pickedTotal, pickedGross, pickedPayload } from './WalkInServicePicker';
import PaymentForm, { emptyPart, validateParts, toPayload } from '../../components/PaymentForm';

const REASONS = {
  NO_PREVIOUS_CONSULTATION: 'لا توجد زيارة سابقة لهذا المريض عند هذا الطبيب خلال مدة إعادة الكشف',
  NO_RULE: 'لا توجد قاعدة إعادة كشف لهذا التخصص',
  WINDOW_EXPIRED: 'انتهت مدة إعادة الكشف، يلزم كشف جديد'
};

/**
 * Registers a visit: specialty + doctor + visit type (consultation / follow-up),
 * fee comes from the service catalog, paid in full (cash / wallets, split allowed).
 */
export default function RegisterVisitModal({ patient, specialties, onClose, onDone }) {
  const [specialtyId, setSpecialtyId] = useState(specialties[0]?.id || '');
  const [doctorId, setDoctorId] = useState('');
  const [doctors, setDoctors] = useState([]);
  const [visitType, setVisitType] = useState('CONSULTATION');
  const [walkIn, setWalkIn] = useState(''); // '' | 'LAB' | 'RADIOLOGY' (مريض خارجي بدون كشف)
  const [picked, setPicked] = useState([]);
  const [priority, setPriority] = useState(false);
  const [notes, setNotes] = useState('');
  const [pricing, setPricing] = useState(null);
  const [parts, setParts] = useState([emptyPart()]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!specialtyId) return;
    getDoctorsLoad(specialtyId).then(setDoctors).catch(() => setDoctors([]));
  }, [specialtyId]);

  useEffect(() => {
    if (walkIn || !specialtyId) { setPricing(null); return; }
    const qs = new URLSearchParams({ patientId: patient.id, specialtyId, ...(doctorId ? { doctorId } : {}) });
    let cancelled = false;
    api(`/visits/pricing?${qs}`)
      .then((p) => { if (!cancelled) { setPricing(p); setVisitType(p.suggestedType); setError(''); } })
      .catch((e) => { if (!cancelled) { setPricing(null); setError(e.message); } });
    return () => { cancelled = true; };
  }, [patient.id, specialtyId, doctorId, walkIn]);

  const section = pricing ? (visitType === 'FOLLOW_UP' ? pricing.followUp : pricing.consultation) : null;
  const discountPct = Number(patient.discount?.percent || 0);
  const total = walkIn ? pickedTotal(picked, discountPct) : (section?.net ?? 0);

  // keep a single payment part equal to the fee whenever the fee changes
  useEffect(() => {
    setParts((prev) => (prev.length === 1 ? [{ ...prev[0], amount: total ? String(total) : '' }] : prev));
  }, [total]);

  const followBlocked = useMemo(() => !walkIn && visitType === 'FOLLOW_UP' && pricing && !pricing.followUp.eligible, [visitType, pricing, walkIn]);
  const noPriceBlocked = Boolean(
    !walkIn &&
    section &&
    (section.priceSource === 'NONE' ||
      (section.priceSource === 'DEFAULT' && Number(section.price) === 0 && visitType === 'CONSULTATION'))
  );
  const noPriceWarning = noPriceBlocked;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (walkIn) {
      if (!picked.length) { setError('اختر خدمة واحدة على الأقل'); return; }
      if (total > 0) { const msg = validateParts(parts, total); if (msg) { setError(msg); return; } }
      setBusy(true);
      try {
        const data = await api('/visits/walk-in', {
          method: 'POST',
          body: JSON.stringify({ patientId: patient.id, department: walkIn, items: pickedPayload(picked), priority, receptionistNotes: notes, payments: total > 0 ? toPayload(parts) : [] })
        });
        setResult(data); onDone?.(data);
      } catch (exception) { setError(exception.message); } finally { setBusy(false); }
      return;
    }
    if (!pricing || !section?.serviceName) {
      setError('لا توجد خدمة كشف مسعّرة لهذا التخصص في دليل الخدمات');
      return;
    }
    if (followBlocked) { setError(REASONS[pricing.followUp.reason] || 'لا يمكن تسجيل إعادة كشف'); return; }
    if (total > 0) {
      const msg = validateParts(parts, total);
      if (msg) { setError(msg); return; }
    }
    setBusy(true);
    try {
      const data = await api('/visits', {
        method: 'POST',
        body: JSON.stringify({
          patientId: patient.id,
          specialtyId,
          ...(doctorId ? { doctorId } : {}),
          priority,
          receptionistNotes: notes,
          visitType,
          payments: total > 0 ? toPayload(parts) : []
        })
      });
      setResult(data);
      onDone?.(data);
    } catch (exception) {
      setError(exception.message);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="modal-overlay">
        <div className="card" style={{ maxWidth: 440, width: '100%', textAlign: 'center' }}>
          <h2>✔ تم التسجيل والدفع</h2>
          <p style={{ margin: '10px 0' }}>رمز الدور: <b dir="ltr">{result.visit?.queueCode || `#${result.visit?.queueNumber}`}</b></p>
          {result.documentWarning && <div className="alert alert-warning">{result.documentWarning}</div>}
          <div className="row-wrap" style={{ justifyContent: 'center', marginTop: 12 }}>
            {result.invoice?._id || result.invoice?.id ? (
              <button type="button" className="btn btn-primary" onClick={() => openPdf(`/invoices/${result.invoice._id || result.invoice.id}/pdf`).catch((x) => setError(x.message))}>
                طباعة الفاتورة (PDF)
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary" onClick={onClose}>إغلاق</button>
          </div>
          {error && <div className="alert alert-error">{error}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay">
      <div className="card" style={{ maxWidth: 560, width: '100%' }}>
        <h2>تسجيل زيارة: {patient.fullName}</h2>
        {patient.discount && (
          <p style={{ margin: '6px 0' }}>
            <span className="badge badge-vip">★ خصم {patient.discount.percent}% — {patient.discount.label}</span>
          </p>
        )}
        <form onSubmit={submit} style={{ marginTop: 12 }}>
          <div className="form-group">
            <label>نوع الزيارة</label>
            <div className="row-wrap">
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" style={{ width: 'auto' }} checked={!walkIn && visitType === 'CONSULTATION'} onChange={() => { setWalkIn(''); setVisitType('CONSULTATION'); setPicked([]); }} /> كشف
              </label>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" style={{ width: 'auto' }} checked={!walkIn && visitType === 'FOLLOW_UP'} disabled={!pricing?.followUp?.eligible && !(!walkIn && visitType === 'FOLLOW_UP')} onChange={() => { setWalkIn(''); setVisitType('FOLLOW_UP'); setPicked([]); }} /> إعادة كشف
              </label>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" style={{ width: 'auto' }} checked={walkIn === 'LAB'} onChange={() => { setWalkIn('LAB'); setPicked([]); }} /> تحاليل
              </label>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" style={{ width: 'auto' }} checked={walkIn === 'RADIOLOGY'} onChange={() => { setWalkIn('RADIOLOGY'); setPicked([]); }} /> أشعة
              </label>
            </div>
            {!walkIn && pricing?.followUp?.eligible && (
              <div className="muted">متاح إعادة كشف مجانية/مخفّضة — متبقٍ {pricing.followUp.daysLeft} يوم من أصل {pricing.followUp.windowDays}</div>
            )}
            {!walkIn && pricing && !pricing.followUp.eligible && (
              <div className="muted">إعادة الكشف غير متاحة: {REASONS[pricing.followUp.reason] || '—'}</div>
            )}
            {walkIn && <div className="muted">مريض خارجي: بدون تخصص أو طبيب — يُدفع ثم يتوجه للمعمل/الأشعة برقم الدور.</div>}
          </div>

          {walkIn ? (
            <>
              <WalkInServicePicker department={walkIn} picked={picked} onChange={setPicked} />
              <div className="alert" style={{ background: '#f8fafc', color: '#1f2937', borderColor: '#e2e8f0' }}>
                <div className="row-wrap" style={{ justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>المطلوب دفعه ({picked.length} خدمة)</span><span>{money(total)}</span>
                </div>
                {discountPct > 0 && (
                  <div className="row-wrap muted" style={{ justifyContent: 'space-between' }}>
                    <span>الإجمالي {money(pickedGross(picked))} — خصم {discountPct}%</span><span>- {money(Math.round((pickedGross(picked) - total) * 100) / 100)}</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="grid-auto">
              <div className="form-group">
                <label>التخصص</label>
                <select value={specialtyId} onChange={(e) => { setSpecialtyId(e.target.value); setDoctorId(''); }} required>
                  <option value="" disabled>اختر التخصص</option>
                  {specialties.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>الطبيب</label>
                <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
                  <option value="">تلقائي (الأقل انتظارًا)</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} (انتظار: {d.activeLoad}{d.roomName ? ` — ${d.roomName}` : ''})</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {!walkIn && section && (
            <div className="alert" style={{ background: '#f8fafc', color: '#1f2937', borderColor: '#e2e8f0' }}>
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <span>{section.serviceName || 'خدمة غير معرّفة'}</span>
                <span>السعر: {money(section.price)}</span>
              </div>
              {section.discount > 0 && (
                <div className="row-wrap" style={{ justifyContent: 'space-between', color: '#7a5b00' }}>
                  <span>{pricing?.discount?.label || 'خصم'} ({section.discountPercent}%)</span>
                  <span>- {money(section.discount)}</span>
                </div>
              )}
              <div className="row-wrap" style={{ justifyContent: 'space-between', fontWeight: 700, marginTop: 4 }}>
                <span>المطلوب دفعه</span>
                <span>{money(section.net)}</span>
              </div>
            </div>
          )}

          {noPriceWarning && (
            <div className="alert alert-error" style={{ background: '#fef3c7', color: '#92400e', borderColor: '#fde68a' }}>
              لا يوجد سعر محدد لهذا الطبيب — حدد سعرًا للطبيب أو سعرًا افتراضيًا من كتالوج الخدمات
            </div>
          )}

          {total > 0 && !followBlocked && (
            <div className="form-group">
              <label>الدفع (يجب سداد المبلغ كاملًا)</label>
              <PaymentForm total={total} parts={parts} onChange={setParts} />
            </div>
          )}

          <div className="form-group">
            <label><input type="checkbox" style={{ width: 'auto' }} checked={priority} onChange={(e) => setPriority(e.target.checked)} /> حالة عاجلة</label>
          </div>
          <div className="form-group">
            <label>{walkIn ? 'ملاحظات' : 'ملاحظات للدكتور'}</label>
            <textarea rows="2" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {error && <div className="alert alert-error">{error}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-success" style={{ flex: 1 }} disabled={busy || (walkIn ? picked.length === 0 : (!pricing || followBlocked || noPriceBlocked))}>
              {busy ? 'جارٍ التسجيل…' : 'تسجيل ودفع'}
            </button>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>إلغاء</button>
          </div>
        </form>
      </div>
    </div>
  );
}
