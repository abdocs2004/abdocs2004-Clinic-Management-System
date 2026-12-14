import mongoose from 'mongoose';

const payrollAdjustmentSchema = new mongoose.Schema(
  {
    period: { type: mongoose.Schema.Types.ObjectId, ref: 'PayrollPeriod', required: true },
    month: { type: String, required: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['ADVANCE', 'PENALTY', 'BONUS'], required: true },
    amountCents: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

payrollAdjustmentSchema.index({ period: 1, doctor: 1 });

export default mongoose.model('PayrollAdjustment', payrollAdjustmentSchema);
