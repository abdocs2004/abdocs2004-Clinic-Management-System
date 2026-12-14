import mongoose from 'mongoose';

const roomSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  code: { type: String, trim: true, maxlength: 10 },
  active: { type: Boolean, default: true, index: true }
}, { timestamps: true });

roomSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { active: true } });

export default mongoose.model('Room', roomSchema);
