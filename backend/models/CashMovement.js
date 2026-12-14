import mongoose from 'mongoose';

const cashMovementSchema = new mongoose.Schema(
  {
    shift: { type: mongoose.Schema.Types.ObjectId, ref: 'CashShift', required: true, index: true },
    type: { type: String, required: true, enum: ['CASH_OUT', 'CASH_IN'] },
    amount: { type: Number, required: true, min: 0.01 },
    reason: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
    category: { type: String, trim: true, maxlength: 40 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

export default mongoose.model('CashMovement', cashMovementSchema);
