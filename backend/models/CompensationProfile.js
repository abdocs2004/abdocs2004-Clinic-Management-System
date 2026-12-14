import mongoose from 'mongoose';

// ملف تعويضات الدكتور: راتب أساسي ثابت + نسبة واحدة تُطبَّق على صافي ما دفعه مرضاه
// (كشف + تحاليل + أشعة طلبها) بعد الخصم، وتُحتسب عند سداد الفاتورة.
const compensationProfileSchema = new mongoose.Schema(
  {
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    effectiveFrom: { type: Date, required: true },
    baseSalaryCents: { type: Number, required: true, min: 0, default: 0 },
    profitPercentBp: { type: Number, required: true, min: 0, max: 10000, default: 0 }, // 1000 = 10%
    notes: { type: String, trim: true, maxlength: 300 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

compensationProfileSchema.index({ doctor: 1, effectiveFrom: -1 }, { unique: true });

export default mongoose.model('CompensationProfile', compensationProfileSchema);
