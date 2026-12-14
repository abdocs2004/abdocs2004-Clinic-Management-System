import mongoose from 'mongoose';

const payrollPeriodSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, unique: true, match: /^\d{4}-\d{2}$/ },
    status: { type: String, enum: ['OPEN', 'CLOSED', 'REOPENED'], default: 'OPEN' },
    revision: { type: Number, default: 1, min: 1 },
    closedAt: { type: Date },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reopenedAt: { type: Date },
    reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reopenReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

export default mongoose.model('PayrollPeriod', payrollPeriodSchema);
