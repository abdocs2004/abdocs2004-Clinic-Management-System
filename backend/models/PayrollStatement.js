import mongoose from 'mongoose';

const payrollStatementSchema = new mongoose.Schema(
  {
    period: { type: mongoose.Schema.Types.ObjectId, ref: 'PayrollPeriod', required: true },
    month: { type: String, required: true },
    revision: { type: Number, required: true, default: 1 },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['DRAFT', 'APPROVED'], default: 'APPROVED' },
    profileSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    summary: { type: mongoose.Schema.Types.Mixed, required: true },
    byCategory: { type: [mongoose.Schema.Types.Mixed], default: [] },
    lines: { type: [mongoose.Schema.Types.Mixed], default: [] },
    adjustments: { type: [mongoose.Schema.Types.Mixed], default: [] },
    paidCents: { type: Number, default: 0, min: 0 },
    payoutStatus: { type: String, enum: ['UNPAID', 'PARTIAL', 'PAID'], default: 'UNPAID' },
    payouts: {
      type: [
        new mongoose.Schema(
          {
            amountCents: { type: Number, required: true, min: 1 },
            shiftId: { type: mongoose.Schema.Types.ObjectId, ref: 'CashShift' },
            cashMovementId: { type: mongoose.Schema.Types.ObjectId, ref: 'CashMovement' },
            idempotencyKey: { type: String, trim: true },
            paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
            paidAt: { type: Date, default: Date.now },
          },
          { _id: true }
        ),
      ],
      default: [],
    },
    closedAt: { type: Date },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

payrollStatementSchema.index({ period: 1, doctor: 1, revision: -1 }, { unique: true });

export default mongoose.model('PayrollStatement', payrollStatementSchema);
