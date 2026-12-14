import mongoose from 'mongoose';

// موظفو الاستقبال الذين يتناوبون على حساب الاستقبال. يختار الموظف اسمه من
// هذه القائمة عند فتح الوردية، ويديرها المدير.
const receptionEmployeeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

receptionEmployeeSchema.index({ name: 1 }, { unique: true, partialFilterExpression: { active: true } });

export default mongoose.model('ReceptionEmployee', receptionEmployeeSchema);
