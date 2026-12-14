import mongoose from 'mongoose';
import { PAYMENT_METHODS } from '../config/paymentMethods.js';

const paymentSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
    type: { type: String, required: true, enum: ['PAYMENT', 'REFUND'] },
    method: { type: String, required: true, enum: PAYMENT_METHODS },
    walletProvider: { type: String, trim: true, maxlength: 30 },
    amount: { type: Number, required: true, min: 0.01 },
    reference: { type: String, trim: true, maxlength: 60 },
    reason: { type: String, trim: true, maxlength: 200 },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    shift: { type: mongoose.Schema.Types.ObjectId, ref: 'CashShift', required: true },
    note: { type: String, trim: true, maxlength: 200 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

paymentSchema.index({ invoice: 1 });
paymentSchema.index({ shift: 1 });
paymentSchema.index({ patient: 1, createdAt: -1 });
paymentSchema.index({ createdAt: -1 });
paymentSchema.index({ createdAt: -1, method: 1 });

export default mongoose.model('Payment', paymentSchema);
