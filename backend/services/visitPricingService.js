import Visit from '../models/Visit.js';
import Patient from '../models/Patient.js';
import User from '../models/User.js';
import { resolvePatientDiscount } from './patientDiscountService.js';
import { resolveConsultationPrice } from './serviceCatalogService.js';
import { dayKey } from '../utils/clock.js';
import { fromCents, toCents } from '../utils/money.js';

function dayKeyToUtcMs(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

// عدد الأيام التقويمية بين يومين (بتوقيت العيادة)
export function calendarDaysBetween(from, to = new Date()) {
  return Math.round((dayKeyToUtcMs(dayKey(to)) - dayKeyToUtcMs(dayKey(from))) / 86400000);
}

// قاعدة إعادة الكشف: تسري من تاريخ آخر كشف جديد لنفس الطبيب
// لمدة windowDays يومًا؛ بعدها يُدفع كشف جديد كاملًا.
export function evaluateFollowUp({ lastConsultationDate, windowDays, now = new Date() }) {
  const window = Number(windowDays || 0);
  if (!lastConsultationDate) return { eligible: false, reason: 'NO_PREVIOUS_CONSULTATION', daysLeft: 0 };
  if (!(window > 0)) return { eligible: false, reason: 'NO_RULE', daysLeft: 0 };
  const elapsed = calendarDaysBetween(lastConsultationDate, now);
  if (elapsed > window) return { eligible: false, reason: 'WINDOW_EXPIRED', daysLeft: 0, elapsed };
  return { eligible: true, reason: null, daysLeft: window - elapsed, elapsed };
}

// خصم المريض الدائم يسري على الكشف وإعادة الكشف وكل خدمة.
export function computeVisitFee({ price, referralPercent = 0 }) {
  const priceCents = toCents(price || 0);
  const pct = Math.min(100, Math.max(0, Number(referralPercent || 0)));
  const discountCents = pct > 0 ? Math.round((priceCents * pct) / 100) : 0;
  return {
    price: fromCents(priceCents),
    discount: fromCents(discountCents),
    net: fromCents(priceCents - discountCents),
    netCents: priceCents - discountCents,
    discountPercent: pct,
  };
}

// يعيد تسعير الزيارة لمريض وتخصص (ودكتور اختياري) كما سيظهر في شاشة التسجيل.
export async function getVisitPricing({ patientId, specialtyId, doctorId }) {
  const patient = await Patient.findById(patientId).select('phoneNormalized discountPercent discountNote staffRelative').lean();
  let doctor = doctorId;
  if (!doctor) {
    const anyDoctor = await User.findOne({ role: 'DOCTOR', active: true, specialty: specialtyId }).select('_id').lean();
    doctor = anyDoctor?._id;
  }

  const [consult, follow, lastConsultation, referral] = await Promise.all([
    resolveConsultationPrice(doctor, specialtyId, 'CONSULTATION'),
    resolveConsultationPrice(doctor, specialtyId, 'FOLLOW_UP'),
    doctor
      ? Visit.findOne({
          patient: patientId,
          doctor,
          visitType: { $ne: 'FOLLOW_UP' },
          status: { $ne: 'CANCELLED' },
        })
          .sort({ visitDate: -1 })
          .select('visitDate')
          .lean()
      : Promise.resolve(null),
    resolvePatientDiscount(patient),
  ]);

  const windowDays = follow.service?.followUpWindowDays || 0;
  const followState = evaluateFollowUp({ lastConsultationDate: lastConsultation?.visitDate, windowDays });
  const referralPercent = referral?.percent || 0;
  const consultationFee = computeVisitFee({ price: consult.price, referralPercent });
  const followFee = computeVisitFee({ price: follow.price, referralPercent });

  return {
    consultation: {
      available: Boolean(consult.service),
      serviceName: consult.service?.nameAr || null,
      priceSource: consult.priceSource,
      ...consultationFee,
    },
    followUp: {
      available: Boolean(follow.service) && windowDays > 0,
      serviceName: follow.service?.nameAr || null,
      priceSource: follow.priceSource,
      windowDays,
      eligible: followState.eligible,
      reason: followState.reason,
      daysLeft: followState.daysLeft,
      lastConsultationDate: lastConsultation?.visitDate || null,
      ...followFee,
    },
    discount: referral
      ? { percent: referral.percent, source: referral.source, label: referral.label }
      : null,
    suggestedType: followState.eligible ? 'FOLLOW_UP' : 'CONSULTATION',
  };
}
