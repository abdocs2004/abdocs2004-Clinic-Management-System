import mongoose from 'mongoose';

const dayClosingHistorySchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['CLOSED', 'REOPENED', 'RECLOSED'], required: true },
    at: { type: Date, required: true, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false }
);

const dayClosingSchema = new mongoose.Schema(
  {
    dayKey: { type: String, required: true, unique: true },
    status: { type: String, enum: ['CLOSED', 'REOPENED'], default: 'CLOSED' },
    revision: { type: Number, default: 1 },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    closedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    closedAt: { type: Date, required: true, default: Date.now },
    note: { type: String, trim: true, maxlength: 300 },
    history: { type: [dayClosingHistorySchema], default: [] },
    reopenedAt: { type: Date },
    reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reopenReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

export default mongoose.model('DayClosing', dayClosingSchema);
