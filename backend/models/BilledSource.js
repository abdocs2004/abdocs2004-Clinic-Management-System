import mongoose from 'mongoose';

const billedSourceSchema = new mongoose.Schema(
  {
    sourceType: { type: String, required: true, enum: ['DENTAL_ENTRY'], default: 'DENTAL_ENTRY' },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    active: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

billedSourceSchema.index(
  { sourceType: 1, sourceId: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);

export default mongoose.model('BilledSource', billedSourceSchema);
