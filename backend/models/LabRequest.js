import mongoose from 'mongoose';
import { ORDER_ITEM_STATUS } from '../config/medicalOrders.js';

export const LAB_STATUS = ORDER_ITEM_STATUS;

const labRequestSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
  // بلا طبيب = مريض خارجي سجّله الاستقبال مباشرة
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  specialty: { type: mongoose.Schema.Types.ObjectId, ref: 'Specialty', index: true },
  testType: { type: String, required: true, trim: true, maxlength: 120 },
  reason: { type: String, maxlength: 1000 },
  clinicalNotes: { type: String, maxlength: 1000 },
  priority: { type: Boolean, default: false },
  status: { type: String, enum: LAB_STATUS, default: 'PENDING_PAYMENT', index: true },
  result: { type: String, maxlength: 4000 },
  resultAttachment: { type: mongoose.Schema.Types.ObjectId, ref: 'PatientAttachment' },
  // ربط الطلب بكتالوج الخدمات وأمر الطلب والفاتورة (الاسم والكود محفوظان وقت الطلب)
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalServiceOrder', index: true },
  service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
  serviceCode: { type: String, trim: true, maxlength: 30 },
  serviceName: { type: String, trim: true, maxlength: 120 },
  categoryName: { type: String, trim: true, maxlength: 80 },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' },
  paidAt: Date,
  cancelReason: { type: String, maxlength: 300 },
  requestedAt: { type: Date, default: Date.now, index: true },
  startedAt: Date,
  completedAt: Date,
  cancelledAt: Date
}, { timestamps: true });

labRequestSchema.index({ status: 1, requestedAt: 1 });
labRequestSchema.index({ doctor: 1, status: 1 });

export default mongoose.model('LabRequest', labRequestSchema);
