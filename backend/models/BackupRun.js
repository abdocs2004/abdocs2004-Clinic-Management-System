import mongoose from 'mongoose';

const backupRunSchema = new mongoose.Schema(
  {
    startedAt: { type: Date, required: true, default: Date.now },
    finishedAt: { type: Date },
    trigger: {
      type: String,
      required: true,
      enum: ['SCHEDULED', 'CATCHUP', 'MANUAL', 'CLI', 'PRE_UPDATE'],
    },
    status: {
      type: String,
      required: true,
      enum: ['RUNNING', 'OK', 'FAILED', 'VERIFY_FAILED'],
      default: 'RUNNING',
    },
    fileName: { type: String },
    sizeBytes: { type: Number },
    sha256: { type: String },
    encrypted: { type: Boolean, default: false },
    counts: { type: mongoose.Schema.Types.Mixed },
    countDiffs: { type: mongoose.Schema.Types.Mixed },
    durationMs: { type: Number },
    extra: {
      configured: { type: Boolean, default: false },
      status: { type: String, enum: ['OK', 'FAILED', 'SKIPPED'], default: 'SKIPPED' },
      message: { type: String },
    },
    error: { type: String },
    note: { type: String },
  },
  { timestamps: true }
);

backupRunSchema.index({ startedAt: -1 });

export default mongoose.model('BackupRun', backupRunSchema);
