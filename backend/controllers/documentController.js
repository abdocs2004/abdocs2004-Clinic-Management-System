import fs from 'node:fs';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { assertTreatingDoctor } from '../utils/access.js';
import Prescription from '../models/Prescription.js';
import { listDocuments, getDocumentFile, markPrinted, createPrescriptionDocument, publicDocument } from '../services/documentService.js';

export const list = asyncHandler(async (req, res) => {
  const { patientId, docType, printed, q, limit } = req.query;
  if (req.user.role === 'DOCTOR') {
    if (!patientId) throw new ApiError(400, 'patientId مطلوب');
    await assertTreatingDoctor(patientId, req.user);
  }
  const data = await listDocuments({ patientId, docType, printed, q, limit });
  res.json({ success: true, data });
});

export const file = asyncHandler(async (req, res) => {
  const { doc, filePath } = await getDocumentFile(req.params.id);
  await assertTreatingDoctor(doc.patient, req.user);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(doc.originalName)}`);
  fs.createReadStream(filePath).pipe(res);
});

export const printed = asyncHandler(async (req, res) => {
  const doc = await markPrinted(req.params.id, req.user);
  res.json({ success: true, data: { id: doc._id, printedAt: doc.printedAt } });
});

// إعادة توليد PDF الوصفة (مثلًا إذا تعذر التوليد وقت إنهاء الكشف)
export const regeneratePrescription = asyncHandler(async (req, res) => {
  const rx = await Prescription.findById(req.params.id).select('patient doctor');
  if (!rx) throw new ApiError(404, 'الوصفة غير موجودة');
  if (req.user.role === 'DOCTOR' && String(rx.doctor) !== String(req.user._id)) {
    throw new ApiError(403, 'هذه الوصفة تخص طبيبًا آخر');
  }
  const doc = await createPrescriptionDocument(rx._id, req.user);
  res.json({ success: true, data: publicDocument(doc) });
});
