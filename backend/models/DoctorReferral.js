import mongoose from 'mongoose';
import { normalizePhone } from '../utils/phone.js';

// «توصية»: قريب لدكتور يسجله الدكتور ليحصل على خصم الكشف عند الاستقبال.
const doctorReferralSchema = new mongoose.Schema(
  {
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    phoneNormalized: { type: String, index: true },
    relationship: { type: String, trim: true, maxlength: 60 },
    notes: { type: String, trim: true, maxlength: 200 },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

doctorReferralSchema.pre('save', function syncPhone(next) {
  if (this.isModified('phone') || !this.phoneNormalized) {
    this.phoneNormalized = normalizePhone(this.phone) || undefined;
  }
  next();
});

doctorReferralSchema.index({ doctor: 1, phoneNormalized: 1 }, { unique: true, partialFilterExpression: { active: true, phoneNormalized: { $type: 'string' } } });

export default mongoose.model('DoctorReferral', doctorReferralSchema);
