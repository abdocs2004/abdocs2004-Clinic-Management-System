import mongoose from 'mongoose';
import { DENTAL_RESULT_STATUSES } from '../config/dental.js';

const dentalProcedureSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 30 },
    nameAr: { type: String, required: true, trim: true, maxlength: 60 },
    dentition: { type: String, required: true, enum: ['PERMANENT', 'PRIMARY', 'BOTH'], default: 'BOTH' },
    scope: { type: String, enum: ['TOOTH', 'MOUTH'], default: 'TOOTH' },
    resultStatus: { type: String, required: true, enum: DENTAL_RESULT_STATUSES, default: 'TREATED' },
    defaultPrice: { type: Number, min: 0 },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

dentalProcedureSchema.index({ active: 1, order: 1 });

export default mongoose.model('DentalProcedure', dentalProcedureSchema);
