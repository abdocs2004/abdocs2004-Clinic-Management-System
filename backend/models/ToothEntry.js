import mongoose from 'mongoose';
import { DENTAL_FINDINGS, DENTAL_RESULT_STATUSES, DENTAL_SCOPES, DENTAL_SURFACES } from '../config/dental.js';

const toothEntrySchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    scope: { type: String, enum: DENTAL_SCOPES, default: 'TOOTH' },
    fdi: {
      type: Number,
      required: function () {
        return this.scope !== 'MOUTH';
      },
    },
    surfaces: {
      type: [{ type: String, enum: DENTAL_SURFACES }],
      validate: {
        validator: (arr) => !arr || arr.length <= 5,
        message: 'الحد الأقصى للأسطح 5',
      },
    },
    complaint: { type: String, trim: true, maxlength: 500 },
    findings: {
      type: [{ type: String, enum: DENTAL_FINDINGS }],
      validate: {
        validator: (arr) => !arr || arr.length <= 8,
        message: 'الحد الأقصى للنتائج 8',
      },
    },
    procedure: { type: mongoose.Schema.Types.ObjectId, ref: 'DentalProcedure' },
    procedureCode: { type: String, trim: true, maxlength: 80 },
    procedureName: { type: String, trim: true, maxlength: 80 },
    resultStatus: { type: String, enum: [...DENTAL_RESULT_STATUSES, null], default: null },
    needsMoreSessions: { type: Boolean, default: false },
    sessionNo: { type: Number, min: 1, default: 1 },
    continuesEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'ToothEntry' },
    abandonedAt: { type: Date },
    nextSessionSuggestedAt: { type: Date },
    planItem: { type: mongoose.Schema.Types.ObjectId, ref: 'TreatmentPlanItem' },
    notes: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, default: true },
    voidedAt: { type: Date },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    voidReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

toothEntrySchema.index({ patient: 1, fdi: 1, createdAt: -1 });
toothEntrySchema.index(
  { continuesEntry: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true, continuesEntry: { $exists: true } },
  }
);

export default mongoose.model('ToothEntry', toothEntrySchema);
