import { BRAND } from '../config/brand.js';
import { loadLogo } from './clinicBrandService.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Patient from '../models/Patient.js';
import Visit from '../models/Visit.js';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import Prescription from '../models/Prescription.js';
import MedicalReport from '../models/MedicalReport.js';
import PatientAttachment from '../models/PatientAttachment.js';
import { getSetting } from './settingsService.js';
import { getBillingConfig } from './serviceCatalogService.js';
import { htmlToPdf } from './pdfService.js';
import { invoiceHtml, reportHtml, prescriptionHtml } from './pdfTemplates.js';
import { getUploadsDir, publicAttachment, resolveSafeAttachmentPath, detectFileType } from './attachmentService.js';
import { withQueueCode } from './queueService.js';
import { publicPatient } from '../utils/sanitize.js';
import { emitStaffEvent } from './realtimeHub.js';
import { audit } from '../utils/audit.js';
import { ApiError } from '../utils/apiError.js';

const DOC_META = {
  INVOICE: { category: 'INVOICE', label: 'فاتورة' },
  REPORT: { category: 'MEDICAL_REPORT', label: 'تقرير طبي' },
  PRESCRIPTION: { category: 'PRESCRIPTION', label: 'وصفة طبية' },
  RADIOLOGY: { category: 'IMAGING', label: 'نتيجة أشعة' },
  LAB: { category: 'LAB_RESULT', label: 'نتيجة تحاليل' },
};

export async function getClinicProfileData() {
  await loadLogo(); // يحدّث الشعار المستخدم في قوالب PDF
  const [profile, fallbackName] = await Promise.all([
    getSetting('clinic.profile'),
    getSetting('clinic.name', BRAND.name),
  ]);
  const legacyName = (n) => !n || n === 'نظام عيادة الحياة';
  return {
    name: !legacyName(profile?.name) ? profile.name : !legacyName(fallbackName) ? fallbackName : BRAND.name,
    phone: profile?.phone || '',
    address: profile?.address || BRAND.address,
    currency: profile?.currency || 'ج.م',
  };
}

function writePatientFile(patientId, buffer, ext = '.pdf') {
  const storedName = `${crypto.randomUUID()}${ext}`;
  const filePath = resolveSafeAttachmentPath(patientId, storedName);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer, { flag: 'wx' });
  return { storedName, filePath };
}

// يحفظ ملف PDF (مولَّد أو مرفوع) كمستند في سجل المريض ويُخطر الاستقبال.
export async function saveDocument({ patientId, visitId, doctorId, docType, sourceId, title, description, buffer, user, originalName }) {
  const meta = DOC_META[docType];
  if (!meta) throw new ApiError(400, 'نوع المستند غير صالح');
  const { storedName, filePath } = writePatientFile(patientId, buffer, '.pdf');
  try {
    const doc = await PatientAttachment.create({
      patient: patientId,
      ...(visitId ? { visit: visitId } : {}),
      ...(doctorId ? { doctor: doctorId } : {}),
      ...(sourceId ? { sourceId } : {}),
      docType,
      category: meta.category,
      title: String(title || meta.label).slice(0, 120),
      ...(description ? { description: String(description).slice(0, 300) } : {}),
      originalName: originalName || `${meta.label}.pdf`,
      storedName,
      mimeType: 'application/pdf',
      size: buffer.length,
      sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
      uploadedBy: user._id,
    });
    await audit({ user }, 'DOCUMENT_CREATED', 'PatientAttachment', doc._id, { docType, patientId: String(patientId) });
    emitStaffEvent({ type: 'documents.changed', docType, patientId: String(patientId), doctorId: doctorId ? String(doctorId) : undefined });
    return doc;
  } catch (err) {
    fs.rmSync(filePath, { force: true });
    throw err;
  }
}

async function loadVisitContext(visitId) {
  const visit = await Visit.findById(visitId)
    .populate('patient')
    .populate({ path: 'doctor', select: 'name specialty room', populate: { path: 'room', select: 'name code' } })
    .populate('specialty', 'name code queuePrefix uiProfile');
  if (!visit) throw new ApiError(404, 'الزيارة غير موجودة');
  return visit;
}

export async function buildInvoicePdf(invoiceId) {
  const invoice = await Invoice.findById(invoiceId).lean();
  if (!invoice) throw new ApiError(404, 'الفاتورة غير موجودة');
  const [patientDoc, payments, cfg, clinic] = await Promise.all([
    Patient.findById(invoice.patient),
    Payment.find({ invoice: invoice._id }).sort({ createdAt: 1 }).lean(),
    getBillingConfig(),
    getClinicProfileData(),
  ]);
  const visit = invoice.visit ? withQueueCode(await loadVisitContext(invoice.visit)) : null;
  const buffer = await htmlToPdf(
    invoiceHtml({
      clinic,
      invoice,
      patient: publicPatient(patientDoc),
      visit,
      payments,
      footerNote: cfg.receiptFooter,
    }),
    { paper: 'RECEIPT' }
  );
  return { buffer, invoice, visit };
}

// فاتورة PDF تُحفظ في سجل المريض (واحدة لكل فاتورة، تُحدَّث عند إعادة التوليد).
export async function createInvoiceDocument(invoiceId, user) {
  const { buffer, invoice, visit } = await buildInvoicePdf(invoiceId);
  const existing = await PatientAttachment.findOne({ docType: 'INVOICE', sourceId: invoice._id, removedAt: null });
  if (existing) {
    const filePath = resolveSafeAttachmentPath(existing.patient, existing.storedName);
    fs.writeFileSync(filePath, buffer);
    existing.size = buffer.length;
    existing.sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    await existing.save();
    return existing;
  }
  return saveDocument({
    patientId: invoice.patient,
    visitId: invoice.visit,
    doctorId: visit?.doctor?._id,
    docType: 'INVOICE',
    sourceId: invoice._id,
    title: `فاتورة ${invoice.number || ''}`.trim(),
    buffer,
    user,
    originalName: `${invoice.number || 'invoice'}.pdf`,
  });
}

export async function createPrescriptionDocument(prescriptionId, user) {
  const prescription = await Prescription.findById(prescriptionId).lean();
  if (!prescription) throw new ApiError(404, 'الوصفة غير موجودة');
  const visit = await loadVisitContext(prescription.visit);
  const clinic = await getClinicProfileData();
  const buffer = await htmlToPdf(
    prescriptionHtml({
      clinic,
      patient: publicPatient(visit.patient),
      doctor: visit.doctor,
      specialty: visit.specialty,
      prescription,
    }),
    { paper: 'A5' }
  );
  const existing = await PatientAttachment.findOne({ docType: 'PRESCRIPTION', sourceId: prescription._id, removedAt: null });
  if (existing) {
    fs.writeFileSync(resolveSafeAttachmentPath(existing.patient, existing.storedName), buffer);
    existing.size = buffer.length;
    await existing.save();
    return existing;
  }
  return saveDocument({
    patientId: prescription.patient,
    visitId: prescription.visit,
    doctorId: prescription.doctor,
    docType: 'PRESCRIPTION',
    sourceId: prescription._id,
    title: 'وصفة طبية',
    description: prescription.diagnosis,
    buffer,
    user,
    originalName: 'prescription.pdf',
  });
}

export async function createReportDocument(reportId, user) {
  const report = await MedicalReport.findById(reportId);
  if (!report) throw new ApiError(404, 'التقرير غير موجود');
  const visit = await loadVisitContext(report.visit);
  const clinic = await getClinicProfileData();
  const buffer = await htmlToPdf(
    reportHtml({
      clinic,
      patient: publicPatient(visit.patient),
      doctor: visit.doctor,
      specialty: visit.specialty,
      report: report.toObject(),
    })
  );
  const doc = await saveDocument({
    patientId: report.patient,
    visitId: report.visit,
    doctorId: report.doctor,
    docType: 'REPORT',
    sourceId: report._id,
    title: report.title || 'تقرير طبي',
    description: report.diagnosis,
    buffer,
    user,
    originalName: 'medical-report.pdf',
  });
  report.document = doc._id;
  await report.save();
  return doc;
}

// ---- قراءة المستندات (قائمة الطباعة في الاستقبال وسجل المريض) ----

const populateDoc = (query) => query
  .populate('patient', 'serialNumber fullName phone')
  .populate('doctor', 'name')
  .populate('uploadedBy', 'name role')
  .populate('printedBy', 'name');

export function publicDocument(doc) {
  const v = doc.toObject ? doc.toObject() : doc;
  return {
    ...publicAttachment(v),
    docType: v.docType,
    patient: v.patient && v.patient._id
      ? { id: v.patient._id, _id: v.patient._id, fullName: v.patient.fullName, serialNumber: v.patient.serialNumber, phone: v.patient.phone }
      : v.patient,
    doctor: v.doctor && v.doctor._id ? { id: v.doctor._id, name: v.doctor.name } : null,
    printedAt: v.printedAt || null,
    printedBy: v.printedBy && v.printedBy.name ? v.printedBy.name : null,
  };
}

const PRINTABLE_TYPES = ['INVOICE', 'REPORT', 'PRESCRIPTION', 'RADIOLOGY', 'LAB'];

export async function listDocuments({ patientId, docType, printed, q, limit = 60, doctorId } = {}) {
  const filter = { removedAt: null, docType: { $in: PRINTABLE_TYPES } };
  if (patientId) filter.patient = patientId;
  if (doctorId) filter.doctor = doctorId;
  if (docType && PRINTABLE_TYPES.includes(docType)) filter.docType = docType;
  if (printed === 'true') filter.printedAt = { $ne: null };
  if (printed === 'false') filter.printedAt = null;
  if (q) {
    const regex = new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const patients = await Patient.find({ $or: [{ fullName: regex }, { serialNumber: regex }, { phone: regex }] }).select('_id').limit(100).lean();
    filter.patient = { $in: patients.map((p) => p._id) };
  }
  const docs = await populateDoc(
    PatientAttachment.find(filter).sort({ createdAt: -1 }).limit(Math.min(200, Math.max(1, Number(limit) || 60)))
  );
  return docs.map(publicDocument);
}

export async function getDocumentFile(documentId) {
  const doc = await PatientAttachment.findOne({ _id: documentId, removedAt: null, docType: { $in: PRINTABLE_TYPES } });
  if (!doc) throw new ApiError(404, 'المستند غير موجود');
  const filePath = resolveSafeAttachmentPath(doc.patient, doc.storedName);
  if (!fs.existsSync(filePath)) throw new ApiError(404, 'ملف المستند غير موجود على الخادم');
  return { doc, filePath };
}

export async function markPrinted(documentId, user) {
  const doc = await PatientAttachment.findOneAndUpdate(
    { _id: documentId, removedAt: null, docType: { $in: PRINTABLE_TYPES } },
    { printedAt: new Date(), printedBy: user._id },
    { new: true }
  );
  if (!doc) throw new ApiError(404, 'المستند غير موجود');
  await audit({ user }, 'DOCUMENT_PRINTED', 'PatientAttachment', doc._id, { docType: doc.docType });
  emitStaffEvent({ type: 'documents.changed', docType: doc.docType, patientId: String(doc.patient) });
  return doc;
}

// نتيجة أشعة أو تحاليل بصيغة PDF يرفعها القسم المختص: ترتبط بالمريض وبالدكتور الطالب.
export async function saveResultPdf({ file, docType, request, user, title }) {
  if (!file?.buffer) throw new ApiError(400, 'يرجى إرفاق ملف PDF');
  const detected = detectFileType(file.buffer);
  if (!detected || detected.mimeType !== 'application/pdf') {
    throw new ApiError(415, 'المسموح هو ملف PDF فقط');
  }
  return saveDocument({
    patientId: request.patient,
    visitId: request.visit,
    doctorId: request.doctor,
    docType,
    sourceId: request._id,
    title,
    buffer: file.buffer,
    user,
    originalName: String(file.originalname || '').replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120) || `${docType.toLowerCase()}-result.pdf`,
  });
}

// نتيجة كتابية لمريض خارجي (بلا طبيب): تُحوَّل إلى PDF ليطبعها الاستقبال
export async function saveResultTextDocument({ docType, request, result, title, user }) {
  const visit = await Visit.findById(request.visit).populate('patient').lean();
  const clinic = await getClinicProfileData();
  const buffer = await htmlToPdf(
    reportHtml({
      clinic,
      patient: publicPatient(visit?.patient || (await Patient.findById(request.patient).lean())),
      doctor: null,
      specialty: null,
      report: { title, content: result, diagnosis: '', createdAt: new Date() },
    })
  );
  return saveDocument({
    patientId: request.patient, visitId: request.visit, docType, sourceId: request._id,
    title, buffer, user, originalName: `${docType.toLowerCase()}-result.pdf`,
  });
}

export { getUploadsDir };
