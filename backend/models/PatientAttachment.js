import mongoose from 'mongoose';

export const ATTACHMENT_CATEGORIES = ['EXTERNAL_REPORT', 'LAB_RESULT', 'IMAGING', 'PRESCRIPTION', 'MEDICAL_REPORT', 'INVOICE', 'OTHER'];

// مستندات يولّدها النظام أو ترفعها الأقسام وتصل للاستقبال للطباعة
export const DOCUMENT_TYPES = ['UPLOAD', 'INVOICE', 'REPORT', 'PRESCRIPTION', 'RADIOLOGY', 'LAB'];

const patientAttachmentSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit' },
  fdi: { type: Number, default: null },
  category: { type: String, enum: ATTACHMENT_CATEGORIES, default: 'OTHER' },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 300 },
  originalName: { type: String, required: true, trim: true, maxlength: 255 },
  storedName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  sha256: { type: String, required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  docType: { type: String, enum: DOCUMENT_TYPES, default: 'UPLOAD', index: true },
  // الدكتور المعني بالمستند (يظهر له الملف في لوحته وفي سجل المريض)
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  sourceId: { type: mongoose.Schema.Types.ObjectId, index: true },
  printedAt: { type: Date, default: null },
  printedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  removedAt: { type: Date, default: null },
  removedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  removeReason: { type: String, trim: true, maxlength: 300 }
}, { timestamps: true });

patientAttachmentSchema.index({ patient: 1, removedAt: 1, createdAt: -1 });
patientAttachmentSchema.index({ patient: 1, fdi: 1 });
patientAttachmentSchema.index({ docType: 1, printedAt: 1, createdAt: -1 });

export default mongoose.model('PatientAttachment', patientAttachmentSchema);
