import mongoose from 'mongoose';
import { DEPARTMENTS, ORDER_STATUS, CONTRAST_OPTIONS } from '../config/medicalOrders.js';

// أمر خدمات طبية لزيارة واحدة: يبدأ مسودة عند الدكتور (DRAFT) ويُرسل للاستقبال عند اعتماد الكشف (SUBMITTED)،
// ثم تُصدر له فاتورة (INVOICED) وعند السداد الكامل (PAID) تظهر عناصره في المعمل/الأشعة.
// كل عنصر يتحول عند الإرسال إلى سجل تنفيذ (LabRequest / RadiologyRequest) يحمل نفس _id العنصر.
const itemSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    serviceCode: { type: String, required: true },
    serviceName: { type: String, required: true },
    department: { type: String, enum: DEPARTMENTS, required: true },
    categoryName: { type: String, default: '' },
    options: {
      bodyPart: { type: String, trim: true, maxlength: 80 },
      views: { type: Number, min: 1, max: 20 },
      contrast: { type: String, enum: [...CONTRAST_OPTIONS, null] },
      notes: { type: String, trim: true, maxlength: 300 },
    },
  },
  { _id: true }
);

const orderSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', required: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    source: { type: String, enum: ['DOCTOR', 'WALK_IN'], default: 'DOCTOR' },
    specialty: { type: mongoose.Schema.Types.ObjectId, ref: 'Specialty' },
    status: { type: String, enum: ORDER_STATUS, default: 'DRAFT', index: true },
    items: { type: [itemSchema], default: [] },
    priority: { type: Boolean, default: false },
    clinicalNotes: { type: String, trim: true, maxlength: 1000 },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    submittedAt: Date,
    invoicedAt: Date,
    paidAt: Date,
    cancelledAt: Date,
  },
  { timestamps: true }
);

// مسودة واحدة فقط لكل زيارة → لا تكرار نتيجة الضغط المتكرر
orderSchema.index({ visit: 1 }, { unique: true, partialFilterExpression: { status: 'DRAFT' } });
orderSchema.index({ visit: 1, status: 1 });
orderSchema.index({ status: 1, submittedAt: 1 });

export default mongoose.model('MedicalServiceOrder', orderSchema);
