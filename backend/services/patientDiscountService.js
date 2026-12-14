import Patient from '../models/Patient.js';
import User from '../models/User.js';
import DoctorReferral from '../models/DoctorReferral.js';

const pct = (v) => Math.min(100, Math.max(0, Number(v || 0)));

// يختار الخصم الأعلى فقط (لا تراكم بين الخصومات).
// المصادر: ADMIN (يحدده المدير على المريض)، DOCTOR_RELATIVE (توصية دكتور)،
// STAFF_RELATIVE (قريب موظف — بنسبة ذلك الموظف التي حددها المدير).
function pickDiscount(patient, referral, employee) {
  const candidates = [];
  if (pct(patient.discountPercent) > 0) {
    candidates.push({ percent: pct(patient.discountPercent), source: 'ADMIN', label: patient.discountNote || 'خصم من الإدارة' });
  }
  if (referral?.doctor && referral.doctor.active !== false && pct(referral.doctor.referralDiscountPercent) > 0) {
    candidates.push({
      percent: pct(referral.doctor.referralDiscountPercent), source: 'DOCTOR_RELATIVE',
      label: `قريب د. ${referral.doctor.name}`, referralId: referral._id, doctor: referral.doctor._id,
    });
  }
  if (employee && employee.active !== false && pct(employee.referralDiscountPercent) > 0) {
    candidates.push({
      percent: pct(employee.referralDiscountPercent), source: 'STAFF_RELATIVE',
      label: `قريب الموظف ${employee.name}`, employee: employee._id,
    });
  }
  if (!candidates.length) return null;
  return candidates.sort((a, b) => b.percent - a.percent)[0];
}

const PATIENT_FIELDS = 'phoneNormalized discountPercent discountNote staffRelative';

export async function resolvePatientDiscount(patientOrId) {
  const patient = patientOrId?._id && patientOrId.fullName !== undefined
    ? patientOrId
    : await Patient.findById(patientOrId?._id || patientOrId).select(PATIENT_FIELDS).lean();
  if (!patient) return null;
  const [referral, employee] = await Promise.all([
    patient.phoneNormalized
      ? DoctorReferral.findOne({ phoneNormalized: patient.phoneNormalized, active: true }).sort({ createdAt: -1 })
        .populate('doctor', 'name referralDiscountPercent active').lean()
      : null,
    patient.staffRelative?.employee
      ? User.findById(patient.staffRelative.employee).select('name active referralDiscountPercent').lean()
      : null,
  ]);
  return pickDiscount(patient, referral, employee);
}

// لقطة تُحفظ داخل الفاتورة
export function discountSnapshot(discount) {
  if (!discount || !(discount.percent > 0)) return undefined;
  const { percent, source, label, referralId, employee } = discount;
  return { percent, source, label, ...(referralId ? { referralId } : {}), ...(employee ? { employee } : {}) };
}

// يضيف `discount` لقائمة المرضى (استعلامان فقط مهما كان عدد المرضى)
export async function attachDiscounts(patientDocs, publicList) {
  const plain = patientDocs.map((p) => (p.toObject ? p.toObject() : p));
  const phones = [...new Set(plain.map((p) => p.phoneNormalized).filter(Boolean))];
  const empIds = [...new Set(plain.map((p) => p.staffRelative?.employee).filter(Boolean).map(String))];
  const [referrals, employees] = await Promise.all([
    phones.length ? DoctorReferral.find({ phoneNormalized: { $in: phones }, active: true }).sort({ createdAt: -1 })
      .populate('doctor', 'name referralDiscountPercent active').lean() : [],
    empIds.length ? User.find({ _id: { $in: empIds } }).select('name active referralDiscountPercent').lean() : [],
  ]);
  const refByPhone = new Map();
  for (const r of referrals) if (!refByPhone.has(r.phoneNormalized)) refByPhone.set(r.phoneNormalized, r);
  const empById = new Map(employees.map((e) => [String(e._id), e]));
  return publicList.map((item, i) => {
    const p = plain[i];
    const d = pickDiscount(p, refByPhone.get(p.phoneNormalized), empById.get(String(p.staffRelative?.employee)));
    return { ...item, discount: d ? { percent: d.percent, source: d.source, label: d.label } : null };
  });
}
