import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const USER_ROLES = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'RADIOLOGY', 'ACCOUNTANT', 'LAB'];

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  password: { type: String, required: true, minlength: 8, select: false },
  role: { type: String, enum: USER_ROLES, required: true, index: true },
  // Only meaningful (and required) for role === 'DOCTOR'. A patient's visit
  // stores its own specialty (see Visit model) rather than this being the
  // permanent classifier of the patient — this field just tells the system
  // which specialty queue a given doctor belongs to.
  specialty: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Specialty',
    index: true,
    validate: {
      validator: function specialtyRequiredForDoctors(value) {
        return this.role !== 'DOCTOR' || Boolean(value);
      },
      message: 'A doctor must be assigned a specialty'
    }
  },
  active: { type: Boolean, default: true, index: true },
  // نسبة خصم الكشف لأقارب الدكتور (قسم «توصية»)، يحددها المدير
  referralDiscountPercent: { type: Number, min: 0, max: 100, default: 0 },
  room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room' },
  passwordChangedAt: { type: Date }
}, { timestamps: true });

userSchema.index({ role: 1, specialty: 1, active: 1 });

userSchema.pre('save', async function save(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});
userSchema.methods.comparePassword = function comparePassword(value) { return bcrypt.compare(value, this.password); };
export default mongoose.model('User', userSchema);
