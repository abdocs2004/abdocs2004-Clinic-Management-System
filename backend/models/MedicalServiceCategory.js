import mongoose from 'mongoose';
import { DEPARTMENTS } from '../config/medicalOrders.js';

// تصنيفات قابلة للإدارة لخدمات المعمل والأشعة (لا تُحذف، تُوقف فقط).
const schema = new mongoose.Schema(
  {
    department: { type: String, enum: DEPARTMENTS, required: true },
    code: { type: String, required: true, uppercase: true, trim: true, maxlength: 20 },
    nameAr: { type: String, required: true, trim: true, maxlength: 80 },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

schema.index({ department: 1, code: 1 }, { unique: true });
schema.index({ department: 1, nameAr: 1 }, { unique: true });

export default mongoose.model('MedicalServiceCategory', schema);
