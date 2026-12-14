import mongoose from 'mongoose';
import { DENTAL_SCOPES, DENTAL_SURFACES } from '../config/dental.js';

const treatmentPlanItemSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit' },
    fdi: { type: Number, default: null },
    procedure: { type: mongoose.Schema.Types.ObjectId, ref: 'DentalProcedure' },
    procedureCode: { type: String, trim: true, maxlength: 80 },
    procedureName: { type: String, required: true, trim: true, maxlength: 80 },
    scope: { type: String, enum: DENTAL_SCOPES, default: 'TOOTH' },
    surfaces: {
      type: [{ type: String, enum: DENTAL_SURFACES }],
      validate: {
        validator: (arr) => !arr || arr.length <= 5,
        message: 'الحد الأقصى للأسطح 5',
      },
    },
    quantity: { type: Number, min: 1, max: 99, default: 1 },
    unitPrice: { type: Number, min: 0, default: 0 },
    phase: { type: Number, min: 1, max: 5, default: 1 },
    status: {
      type: String,
      enum: ['PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED'],
      default: 'PLANNED',
    },
    notes: { type: String, trim: true, maxlength: 300 },
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

treatmentPlanItemSchema.index({ patient: 1, status: 1, phase: 1, createdAt: 1 });

export default mongoose.model('TreatmentPlanItem', treatmentPlanItemSchema);
