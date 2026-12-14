import mongoose from 'mongoose';

const specialtySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 20 },
  description: { type: String, maxlength: 500 },
  queuePrefix: { type: String, trim: true, maxlength: 3 },
  uiProfile: { type: String, enum: ['GENERAL', 'DENTAL'], default: 'GENERAL' },
  active: { type: Boolean, default: true, index: true }
}, { timestamps: true });

export default mongoose.model('Specialty', specialtySchema);
