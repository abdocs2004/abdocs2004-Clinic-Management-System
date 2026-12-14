import mongoose from 'mongoose';

// تقرير طبي يكتبه الدكتور داخل النظام ويتحول إلى PDF يُرسل للاستقبال
// ويُحفظ في السجل الطبي للمريض.
const medicalReportSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    visit: { type: mongoose.Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, trim: true, maxlength: 120, default: 'تقرير طبي' },
    diagnosis: { type: String, required: true, trim: true, maxlength: 3000 },
    content: { type: String, required: true, trim: true, maxlength: 6000 },
    recommendations: { type: String, trim: true, maxlength: 3000 },
    document: { type: mongoose.Schema.Types.ObjectId, ref: 'PatientAttachment' },
  },
  { timestamps: true }
);

export default mongoose.model('MedicalReport', medicalReportSchema);
