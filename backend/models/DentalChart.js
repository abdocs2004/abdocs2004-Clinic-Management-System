import mongoose from 'mongoose';

const dentalChartSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, unique: true },
    dentitionMode: { type: String, required: true, enum: ['PERMANENT', 'PRIMARY'], default: 'PERMANENT' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export default mongoose.model('DentalChart', dentalChartSchema);
