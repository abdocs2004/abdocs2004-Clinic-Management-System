import mongoose from 'mongoose';
import { SERVICE_CATEGORIES } from './Service.js';

const invoiceLineSchema = new mongoose.Schema(
  {
    lineNo: { type: Number, required: true },
    serviceCode: { type: String, trim: true, maxlength: 30 },
    description: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, enum: SERVICE_CATEGORIES, default: 'OTHER' },
    quantity: { type: Number, required: true, min: 1, max: 99, default: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 },
    discountAllocated: { type: Number, default: 0, min: 0 },
    net: { type: Number, required: true, min: 0 },
    orderedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    source: {
      type: {
        type: String,
        enum: ['MANUAL', 'VISIT_CONSULTATION', 'DENTAL_ENTRY', 'MEDICAL_ORDER_ITEM'],
        default: 'MANUAL',
      },
      id: { type: mongoose.Schema.Types.ObjectId, default: null },
    },
    notes: { type: String, trim: true, maxlength: 200 },
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    number: { type: String, unique: true, sparse: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
    visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', default: null },
    status: { type: String, enum: ['DRAFT', 'ISSUED', 'PAID', 'VOID'], default: 'DRAFT' },
    lines: { type: [invoiceLineSchema], default: [] },
    subtotal: { type: Number, default: 0, min: 0 },
    discount: {
      type: { type: String, enum: ['AMOUNT', 'PERCENT'], default: 'AMOUNT' },
      value: { type: Number, default: 0, min: 0 },
      reason: { type: String, trim: true, maxlength: 200 },
      appliedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    // خصم «توصية» لأقارب الأطباء: يُطبّق على بند الكشف فقط
    referral: {
      referralId: { type: mongoose.Schema.Types.ObjectId, ref: 'DoctorReferral' },
      doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      percent: { type: Number, min: 0, max: 100 },
    },
    // الخصم الدائم للمريض (إدارة / قريب دكتور / قريب موظف) ويسري على كل البنود
    patientDiscount: {
      percent: { type: Number, min: 0, max: 100 },
      source: { type: String, enum: ['ADMIN', 'DOCTOR_RELATIVE', 'STAFF_RELATIVE'] },
      label: { type: String, trim: true, maxlength: 120 },
      referralId: { type: mongoose.Schema.Types.ObjectId, ref: 'DoctorReferral' },
      employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    referralDiscountTotal: { type: Number, default: 0, min: 0 },
    discountTotal: { type: Number, default: 0, min: 0 },
    total: { type: Number, default: 0, min: 0 },
    paidTotal: { type: Number, default: 0, min: 0 },
    refundedTotal: { type: Number, default: 0, min: 0 },
    balance: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    issuedAt: { type: Date },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    voidedAt: { type: Date },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    voidReason: { type: String, trim: true, maxlength: 300 },
    notes: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

invoiceSchema.index({ patient: 1, createdAt: -1 });
invoiceSchema.index({ visit: 1 });
invoiceSchema.index({ status: 1, createdAt: -1 });
invoiceSchema.index({ 'lines.source.id': 1 });
invoiceSchema.index({ issuedAt: -1 });
invoiceSchema.index({ status: 1, balance: 1, issuedAt: 1 });

export default mongoose.model('Invoice', invoiceSchema);
