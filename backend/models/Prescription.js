import mongoose from 'mongoose';

const itemSchema = new mongoose.Schema({
  medication: { type: String, required: true, trim: true, maxlength: 160 },
  dosage: { type: String, required: true, maxlength: 120 },
  frequency: { type: String, required: true, maxlength: 120 },
  duration: { type: String, required: true, maxlength: 120 },
  quantity: { type: String, maxlength: 60 },
  instructions: { type: String, maxlength: 500 },
  dispensed: { type: Boolean, default: false },
  dispensedAt: Date
}, { _id: true });

const prescriptionSchema = new mongoose.Schema({
  visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', required: true, unique: true, index: true },
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  diagnosis: { type: String, required: true, maxlength: 3000 },
  treatment: { type: String, maxlength: 3000 },
  medicalNotes: { type: String, maxlength: 3000 },
  nextVisitDate: Date,
  // A prescription document is only ever created when the doctor actually
  // prescribes medication (see visitController.completeConsultation), so
  // "at least one item" is a safe invariant rather than an artificial one.
  items: {
    type: [itemSchema],
    required: true,
    validate: { validator: (items) => Array.isArray(items) && items.length > 0, message: 'A prescription must contain at least one medication' }
  },
  status: { type: String, enum: ['PENDING', 'PARTIALLY_DISPENSED', 'COMPLETED'], default: 'PENDING', index: true },
  pharmacyNotes: { type: String, maxlength: 1000 },
  dispensedAt: Date
}, { timestamps: true });

prescriptionSchema.index({ status: 1, createdAt: 1 });

export default mongoose.model('Prescription', prescriptionSchema);
