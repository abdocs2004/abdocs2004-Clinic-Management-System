import mongoose from 'mongoose';
import { normalizePhone } from '../utils/phone.js';

const patientSchema = new mongoose.Schema({
  serialNumber: { type: String, required: true, unique: true, index: true },
  fullName: { type: String, required: true, trim: true, maxlength: 120, index: true },
  dateOfBirth: Date,
  age: { type: Number, min: 0, max: 130 },
  gender: { type: String, enum: ['MALE', 'FEMALE', 'OTHER'] },
  phone: { type: String, required: true, trim: true, index: true },
  phoneNormalized: { type: String, index: true },
  address: { type: String, trim: true, maxlength: 300 },
  emergencyContact: { name: String, phone: String, relationship: String },
  medicalNotes: { type: String, maxlength: 2000 },
  messagingConsent: {
    granted: { type: Boolean, default: false },
    channel: { type: String, enum: ['NONE', 'WHATSAPP', 'SMS'], default: 'NONE' },
    grantedAt: Date,
    withdrawnAt: Date,
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  bloodType: { type: String, enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] },
  allergies: {
    type: [{
      name: { type: String, required: true, trim: true, maxlength: 100 },
      reaction: { type: String, trim: true, maxlength: 200 },
      severity: { type: String, enum: ['MILD', 'MODERATE', 'SEVERE'] }
    }],
    validate: [(arr) => !arr || arr.length <= 30, 'الحد الأقصى للحساسية هو 30 عنصرًا']
  },
  chronicConditions: {
    type: [{
      name: { type: String, required: true, trim: true, maxlength: 120 },
      notes: { type: String, trim: true, maxlength: 300 }
    }],
    validate: [(arr) => !arr || arr.length <= 30, 'الحد الأقصى للأمراض المزمنة هو 30 عنصرًا']
  },
  currentMedications: {
    type: [{
      name: { type: String, required: true, trim: true, maxlength: 120 },
      dose: { type: String, trim: true, maxlength: 100 },
      notes: { type: String, trim: true, maxlength: 200 }
    }],
    validate: [(arr) => !arr || arr.length <= 40, 'الحد الأقصى للأدوية المستمرة هو 40 عنصرًا']
  },
  // خصم دائم يحدده المدير (نسبة مئوية) ويسري على كل ما يُطلب من المريض
  discountPercent: { type: Number, min: 0, max: 100, default: 0 },
  discountNote: { type: String, trim: true, maxlength: 200 },
  discountSetBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // قريب موظف: يستفيد من نسبة الخصم التي حددها المدير لذلك الموظف
  staffRelative: {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    relationship: { type: String, trim: true, maxlength: 60 },
    setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    setAt: Date
  },
  clinicalProfileUpdatedAt: Date,
  clinicalProfileUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  active: { type: Boolean, default: true, index: true }
}, { timestamps: true });

patientSchema.pre('save', function syncNormalizedPhone(next) {
  if (this.isModified('phone') || !this.phoneNormalized) {
    this.phoneNormalized = normalizePhone(this.phone) || undefined;
  }
  next();
});

patientSchema.index({ fullName: 'text', phone: 'text', serialNumber: 'text' });
export default mongoose.model('Patient', patientSchema);
