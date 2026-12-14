import mongoose from 'mongoose';

export const VISIT_STATUS = ['WAITING', 'CALLED', 'IN_CONSULTATION', 'DOCTOR_COMPLETED', 'PHARMACY_PENDING', 'PHARMACY_COMPLETED', 'COMPLETED', 'CANCELLED'];

export const VISIT_TYPES = ['CONSULTATION', 'FOLLOW_UP', 'LAB', 'RADIOLOGY'];
// زيارات خارجية (تحاليل/أشعة فقط): بلا تخصص ولا طبيب ولها دور مستقل
export const WALK_IN_TYPES = ['LAB', 'RADIOLOGY'];

// Statuses that still represent an "active" (non-final, non-pharmacy) queue
// entry. Used to stop a patient from being registered twice on the same day
// and to compute the live queue view.
export const ACTIVE_QUEUE_STATUSES = ['WAITING', 'CALLED', 'IN_CONSULTATION'];
export const FINAL_STATUSES = ['COMPLETED', 'CANCELLED'];

const visitSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  // Specialty belongs to the VISIT, not the patient - the same patient can
  // have an Orthopedics visit today and an Internal Medicine visit next
  // month. The doctor is auto-assigned from this specialty at creation time
  // (see visitController.createVisit) rather than picked by the
  // receptionist.
  specialty: { type: mongoose.Schema.Types.ObjectId, ref: 'Specialty', index: true, required() { return !WALK_IN_TYPES.includes(this.visitType); } },
  visitDate: { type: Date, default: Date.now, index: true },
  queueNumber: { type: Number, required: true },
  priority: { type: Boolean, default: false, index: true },
  // كشف جديد أم إعادة كشف (يحدده الاستقبال عند التسجيل وفق قواعد الكتالوج)
  visitType: { type: String, enum: VISIT_TYPES, default: 'CONSULTATION' },
  invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' },
  receptionistNotes: { type: String, maxlength: 2000 },
  status: { type: String, enum: VISIT_STATUS, default: 'WAITING', index: true },
  calledAt: Date,
  consultationStartedAt: Date,
  doctorCompletedAt: Date,
  pharmacyCompletedAt: Date,
  completedAt: Date,
  cancelledAt: Date,
  cancelReason: { type: String, maxlength: 300 },
  doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  // موظف الاستقبال الذي سجّل الزيارة (تُنسب له في تقارير الموظفين)
  registeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  callCount: { type: Number, default: 0 },
  lastCalledAt: Date,
  calledRoomName: String,
  queuedAt: Date,
  postponeCount: { type: Number, default: 0 },
  consultationDraft: { type: mongoose.Schema.Types.Mixed, select: false },
  consultationDraftUpdatedAt: Date
}, { timestamps: true });

visitSchema.index({ visitDate: 1, specialty: 1, status: 1, priority: -1, queueNumber: 1 });
visitSchema.index({ doctor: 1, status: 1 });
visitSchema.index({ patient: 1, status: 1 });
visitSchema.index({ patient: 1, visitDate: -1 });
visitSchema.index({ doctor: 1 }, { name: 'uniq_doctor_called', unique: true, partialFilterExpression: { status: 'CALLED' } });

export default mongoose.model('Visit', visitSchema);
