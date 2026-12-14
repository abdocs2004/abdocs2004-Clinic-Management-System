import mongoose from 'mongoose';
import { CONTRAST_OPTIONS } from '../config/medicalOrders.js';

export const SERVICE_CATEGORIES = [
  'CONSULTATION',
  'FOLLOW_UP',
  'ULTRASOUND',
  'LAB',
  'RADIOLOGY',
  'DENTAL',
  'PROCEDURE',
  'OTHER',
];

const doctorPriceSchema = new mongoose.Schema(
  {
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const serviceSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 30 },
    nameAr: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true, enum: SERVICE_CATEGORIES, default: 'OTHER' },
    defaultPrice: { type: Number, required: true, min: 0, default: 0 },
    specialty: { type: mongoose.Schema.Types.ObjectId, ref: 'Specialty', default: null },
    doctorPrices: { type: [doctorPriceSchema], default: [] },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    needsPricing: { type: Boolean, default: false },
    // خدمات المعمل والأشعة: تصنيف قابل للإدارة + وصف + خصائص اختيارية (للأشعة)
    medicalCategory: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalServiceCategory', default: null },
    description: { type: String, trim: true, maxlength: 500 },
    attributes: {
      bodyPart: { type: String, trim: true, maxlength: 80 },
      views: { type: Number, min: 1, max: 20 },
      examKind: { type: String, trim: true, maxlength: 80 },
      contrast: { type: String, enum: [...CONTRAST_OPTIONS, null], default: null },
    },
    // لخدمات «إعادة الكشف» فقط: عدد الأيام (من تاريخ الكشف) التي تسري فيها
    // إعادة الكشف بالسعر المحدد (0 جنيه = مجانية). بعدها يُحسب كشف جديد.
    followUpWindowDays: { type: Number, min: 0, max: 365, default: 0 },
  },
  { timestamps: true }
);

serviceSchema.index({ active: 1, category: 1, order: 1 });
serviceSchema.index({ category: 1, medicalCategory: 1 });

export default mongoose.model('Service', serviceSchema);
