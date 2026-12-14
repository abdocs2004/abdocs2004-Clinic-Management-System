import mongoose from 'mongoose';

const cashShiftSchema = new mongoose.Schema(
  {
    cashier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // موظف الاستقبال الذي يستلم الدرج في هذه الوردية (يُختار من قائمة الموظفين)
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'ReceptionEmployee' },
    employeeName: { type: String, trim: true, maxlength: 80 },
    openedAt: { type: Date, required: true, default: Date.now },
    openingFloat: { type: Number, required: true, min: 0, default: 0 },
    status: { type: String, required: true, enum: ['OPEN', 'CLOSED'], default: 'OPEN' },
    closedAt: { type: Date },
    countedCash: { type: Number, min: 0 },
    expectedCash: { type: Number },
    variance: { type: Number },
    closeNote: { type: String, trim: true, maxlength: 300 },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewStatus: { type: String, enum: ['PENDING', 'APPROVED'], default: 'PENDING' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    reviewNote: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

cashShiftSchema.index(
  { cashier: 1 },
  { unique: true, partialFilterExpression: { status: 'OPEN' } }
);
cashShiftSchema.index({ status: 1, reviewStatus: 1, openedAt: -1 });

export default mongoose.model('CashShift', cashShiftSchema);
