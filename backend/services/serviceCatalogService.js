import Service from '../models/Service.js';
import { getSetting, setSetting } from './settingsService.js';
import { round2 } from '../utils/money.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

export const DEFAULT_BILLING_CONFIG = {
  receiptFooter: '',
  overdueDays: 30,
};

export async function getBillingConfig() {
  const existing = await getSetting('billing.config');
  if (existing) {
    // مدة إعادة الكشف أصبحت قاعدة على خدمة «إعادة الكشف» في الكتالوج، والقيم المحذوفة تُتجاهل
    const {
      followUpWindowDays, // eslint-disable-line no-unused-vars
      shiftMaxHours, // eslint-disable-line no-unused-vars
      varianceTolerance, // eslint-disable-line no-unused-vars
      discountApprovalThresholdPercent, // eslint-disable-line no-unused-vars
      ...rest
    } = existing;
    return { ...DEFAULT_BILLING_CONFIG, ...rest };
  }
  await setSetting('billing.config', DEFAULT_BILLING_CONFIG, null);
  return DEFAULT_BILLING_CONFIG;
}

export async function resolveConsultationPrice(doctorId, specialtyId, category = 'CONSULTATION') {
  const candidates = await Service.find({ active: true, category }).sort({ order: 1 }).lean();
  if (!candidates.length) return { service: null, price: 0, priceSource: 'NONE' };

  const specStr = specialtyId ? String(specialtyId) : null;
  const specSvc = specStr ? candidates.find((s) => s.specialty && String(s.specialty) === specStr) : null;
  const svc = specSvc || candidates.find((s) => !s.specialty) || candidates[0];

  const docStr = doctorId ? String(doctorId) : null;
  const docEntry = docStr && Array.isArray(svc.doctorPrices)
    ? svc.doctorPrices.find((d) => String(d.doctor) === docStr)
    : null;

  const price = round2(docEntry ? docEntry.price : svc.defaultPrice);
  const priceSource = docEntry ? 'DOCTOR' : 'DEFAULT';
  return { service: svc, price, priceSource };
}

export async function listServices({ activeOnly = false, category } = {}) {
  const filter = {};
  if (activeOnly) filter.active = true;
  // المعمل والأشعة لهما كتالوج مستقل (medical-catalog) ولا يُضافان كبنود يدوية
  filter.category = category && !MEDICAL_DEPTS.includes(category) ? category : { $nin: MEDICAL_DEPTS };
  return Service.find(filter)
    .populate('specialty', 'name code')
    .populate('doctorPrices.doctor', 'name')
    .sort({ order: 1, nameAr: 1 })
    .lean();
}

const MEDICAL_DEPTS = ['LAB', 'RADIOLOGY'];
const medicalGuard = () => new ApiError(400, 'خدمات المعمل والأشعة تُدار من «كتالوج الخدمات الطبية» في لوحة الإدارة');

export async function createService(payload, user) {
  if (MEDICAL_DEPTS.includes(payload.category)) throw medicalGuard();
  const doc = await Service.create({
    ...payload,
    defaultPrice: round2(payload.defaultPrice ?? 0),
    needsPricing: Number(payload.defaultPrice ?? 0) === 0 ? Boolean(payload.needsPricing) : false,
  });
  await audit(user, 'SERVICE_CREATED', 'Service', doc._id, { code: doc.code, price: doc.defaultPrice });
  return doc;
}

export async function updateService(id, payload, user) {
  const doc = await Service.findById(id);
  if (!doc) throw new ApiError(404, 'الخدمة غير موجودة');
  if (MEDICAL_DEPTS.includes(doc.category) || MEDICAL_DEPTS.includes(payload.category)) throw medicalGuard();

  if (payload.nameAr !== undefined) doc.nameAr = payload.nameAr;
  if (payload.category !== undefined) doc.category = payload.category;
  if (payload.defaultPrice !== undefined) {
    doc.defaultPrice = round2(payload.defaultPrice);
    if (doc.defaultPrice > 0) doc.needsPricing = false;
  }
  if (payload.specialty !== undefined) doc.specialty = payload.specialty || null;
  if (payload.active !== undefined) doc.active = Boolean(payload.active);
  if (payload.order !== undefined) doc.order = payload.order;
  if (payload.needsPricing !== undefined) doc.needsPricing = Boolean(payload.needsPricing);

  await doc.save();
  await audit(user, 'SERVICE_UPDATED', 'Service', doc._id, { code: doc.code, price: doc.defaultPrice, active: doc.active });
  return doc;
}

export async function setDoctorPrices(id, doctorPrices, user) {
  const doc = await Service.findById(id);
  if (!doc) throw new ApiError(404, 'الخدمة غير موجودة');
  if (MEDICAL_DEPTS.includes(doc.category)) throw medicalGuard();
  doc.doctorPrices = (doctorPrices || []).map((dp) => ({
    doctor: dp.doctor,
    price: round2(dp.price),
  }));
  await doc.save();
  await audit(user, 'SERVICE_UPDATED', 'Service', doc._id, { code: doc.code, doctorPricesCount: doc.doctorPrices.length });
  return doc;
}
