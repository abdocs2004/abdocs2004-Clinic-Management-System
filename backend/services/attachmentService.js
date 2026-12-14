import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Patient from '../models/Patient.js';
import Visit from '../models/Visit.js';
import PatientAttachment from '../models/PatientAttachment.js';
import { ApiError } from '../utils/apiError.js';
import { audit } from '../utils/audit.js';

export const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const MAX_ATTACHMENTS_PER_PATIENT = 200;

export function getUploadsDir() {
  return path.resolve(process.env.UPLOADS_DIR || path.resolve('uploads'));
}

export function getMaxUploadMB() {
  const val = Number(process.env.MAX_UPLOAD_MB || 10);
  return Number.isFinite(val) && val > 0 ? val : 10;
}

export function detectFileType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // PDF: %PDF-
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', ext: '.pdf' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: '.jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: '.png' };
  }
  // WEBP: RIFF....WEBP
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mimeType: 'image/webp', ext: '.webp' };
  }
  return null;
}

function sanitizeOriginalName(name = 'file') {
  const base = path.basename(String(name)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return (base || 'file').slice(0, 255);
}

export function resolveSafeAttachmentPath(patientId, storedName) {
  const uploadsRoot = getUploadsDir();
  const safeBase = path.basename(String(storedName));
  const target = path.resolve(uploadsRoot, 'patients', String(patientId), safeBase);
  const expectedPrefix = path.resolve(uploadsRoot, 'patients', String(patientId)) + path.sep;
  if (!target.startsWith(expectedPrefix)) {
    throw new ApiError(400, 'مسار الملف غير صالح');
  }
  return target;
}

export function publicAttachment(doc) {
  const v = doc.toObject ? doc.toObject() : doc;
  return {
    id: v._id,
    _id: v._id,
    category: v.category,
    title: v.title,
    description: v.description,
    originalName: v.originalName,
    mimeType: v.mimeType,
    size: v.size,
    visit: v.visit || null,
    docType: v.docType || 'UPLOAD',
    doctor: v.doctor && v.doctor._id ? { id: v.doctor._id, name: v.doctor.name } : (v.doctor || null),
    printedAt: v.printedAt || null,
    fdi: v.fdi ?? null,
    uploadedBy: v.uploadedBy ? { id: v.uploadedBy._id, name: v.uploadedBy.name, role: v.uploadedBy.role } : null,
    createdAt: v.createdAt
  };
}

export async function uploadAttachment(patientId, file, body, req) {
  if (!file || !file.buffer) {
    throw new ApiError(400, 'يرجى إرفاق ملف');
  }

  const detected = detectFileType(file.buffer);
  if (!detected) {
    throw new ApiError(415, 'نوع الملف غير مدعوم. المسموح: PDF أو صورة (JPG / PNG / WEBP)');
  }

  const patient = await Patient.findById(patientId).select('_id active');
  if (!patient || !patient.active) {
    throw new ApiError(404, 'المريض غير موجود أو غير نشط');
  }

  const activeCount = await PatientAttachment.countDocuments({ patient: patient._id, removedAt: null });
  if (activeCount >= MAX_ATTACHMENTS_PER_PATIENT) {
    throw new ApiError(409, 'تم بلوغ الحد الأقصى للمرفقات لهذا المريض (200 مرفق)');
  }

  let visitId;
  if (body.visitId) {
    const visit = await Visit.findOne({ _id: body.visitId, patient: patient._id }).select('_id');
    if (!visit) {
      throw new ApiError(400, 'الزيارة المحددة لا تتبع هذا المريض');
    }
    visitId = visit._id;
  }

  const storedName = `${crypto.randomUUID()}${detected.ext}`;
  const filePath = resolveSafeAttachmentPath(patient._id, storedName);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, file.buffer, { flag: 'wx' });

  const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  try {
    const created = await PatientAttachment.create({
      patient: patient._id,
      ...(visitId ? { visit: visitId } : {}),
      ...(body.fdi !== undefined && body.fdi !== '' && body.fdi !== null ? { fdi: Number(body.fdi) } : {}),
      category: body.category || 'OTHER',
      title: body.title,
      ...(body.description ? { description: body.description } : {}),
      originalName: sanitizeOriginalName(file.originalname),
      storedName,
      mimeType: detected.mimeType,
      size: file.buffer.length,
      sha256,
      uploadedBy: req.user._id
    });

    await audit(req, 'ATTACHMENT_UPLOADED', 'PatientAttachment', created._id, {
      attachmentId: String(created._id),
      category: created.category,
      size: created.size,
      mimeType: created.mimeType
    });

    const populated = await PatientAttachment.findById(created._id).populate('uploadedBy', 'name role');
    return publicAttachment(populated);
  } catch (err) {
    fs.rmSync(filePath, { force: true });
    throw err;
  }
}

export async function listAttachments(patientId, { fdi } = {}) {
  const filter = { patient: patientId, removedAt: null };
  if (fdi !== undefined && fdi !== '' && fdi !== null) {
    filter.fdi = Number(fdi);
  }
  const items = await PatientAttachment.find(filter)
    .populate('uploadedBy', 'name role')
    .populate('doctor', 'name')
    .sort({ createdAt: -1 });
  return items.map(publicAttachment);
}

export async function getAttachmentForDownload(patientId, attachmentId) {
  const doc = await PatientAttachment.findOne({ _id: attachmentId, patient: patientId, removedAt: null });
  if (!doc) {
    throw new ApiError(404, 'المرفق غير موجود');
  }
  const filePath = resolveSafeAttachmentPath(patientId, doc.storedName);
  if (!fs.existsSync(filePath)) {
    throw new ApiError(404, 'ملف المرفق غير موجود على الخادم');
  }
  return { doc, filePath };
}

export async function removeAttachment(patientId, attachmentId, reason, req) {
  const doc = await PatientAttachment.findOneAndUpdate(
    { _id: attachmentId, patient: patientId, removedAt: null },
    { removedAt: new Date(), removedBy: req.user._id, removeReason: reason },
    { new: true }
  );
  if (!doc) {
    throw new ApiError(404, 'المرفق غير موجود');
  }
  await audit(req, 'ATTACHMENT_REMOVED', 'PatientAttachment', doc._id, {
    attachmentId: String(doc._id),
    reason
  });
  return { id: doc._id };
}
