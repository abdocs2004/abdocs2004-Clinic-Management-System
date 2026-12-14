import mongoose from 'mongoose';

const displayMediaSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, enum: ['IMAGE', 'VIDEO'] },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    originalName: { type: String, trim: true, maxlength: 255 },
    storedName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    durationSec: { type: Number, min: 3, max: 120, default: 10 },
    order: { type: Number, default: 0 },
    enabled: { type: Boolean, default: true },
    activeFrom: { type: String, default: null },
    activeTo: { type: String, default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

displayMediaSchema.index({ order: 1 });

export default mongoose.model('DisplayMedia', displayMediaSchema);
