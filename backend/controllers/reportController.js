import MedicalReport from '../models/MedicalReport.js';
import Visit from '../models/Visit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';
import { assertTreatingDoctor } from '../utils/access.js';
import { createReportDocument } from '../services/documentService.js';

const REPORTABLE = ['IN_CONSULTATION', 'DOCTOR_COMPLETED', 'PHARMACY_PENDING', 'PHARMACY_COMPLETED', 'COMPLETED'];

export const createReport = asyncHandler(async (req, res) => {
  const { visitId, title, diagnosis, content, recommendations } = req.body;
  const visit = await Visit.findOne({ _id: visitId, doctor: req.user._id });
  if (!visit) throw new ApiError(404, 'الزيارة غير موجودة أو تخص طبيبًا آخر');
  if (!REPORTABLE.includes(visit.status)) {
    throw new ApiError(409, 'يمكن كتابة التقرير بعد بدء الكشف فقط');
  }
  const report = await MedicalReport.create({
    patient: visit.patient, visit: visit._id, doctor: req.user._id,
    title: title || 'تقرير طبي', diagnosis, content, recommendations: recommendations || undefined,
  });
  await audit(req, 'MEDICAL_REPORT_CREATED', 'MedicalReport', report._id, { visitId: String(visit._id) });
  let document = null;
  try {
    document = await createReportDocument(report._id, req.user);
  } catch (err) {
    console.error('Report PDF failed:', err.message);
    await MedicalReport.deleteOne({ _id: report._id });
    throw err;
  }
  res.status(201).json({ success: true, data: { report, documentId: document._id } });
});

export const listReports = asyncHandler(async (req, res) => {
  const { visitId, patientId } = req.query;
  if (!visitId && !patientId) throw new ApiError(400, 'visitId أو patientId مطلوب');
  const filter = {};
  if (visitId) filter.visit = visitId;
  if (patientId) {
    await assertTreatingDoctor(patientId, req.user);
    filter.patient = patientId;
  }
  const reports = await MedicalReport.find(filter).populate('doctor', 'name').sort({ createdAt: -1 }).lean();
  res.json({ success: true, data: reports });
});
