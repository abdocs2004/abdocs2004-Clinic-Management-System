import fs from 'node:fs';
import { asyncHandler } from '../utils/asyncHandler.js';
import { assertTreatingDoctor } from '../utils/access.js';
import { audit } from '../utils/audit.js';
import {
  ALLOWED_MIME_TYPES,
  getMaxUploadMB,
  uploadAttachment,
  listAttachments,
  getAttachmentForDownload,
  removeAttachment
} from '../services/attachmentService.js';

export const uploadPatientAttachment = asyncHandler(async (req, res) => {
  await assertTreatingDoctor(req.params.id, req.user);
  const created = await uploadAttachment(req.params.id, req.file, req.body, req);
  res.status(201).json({ success: true, data: created });
});

export const listPatientAttachments = asyncHandler(async (req, res) => {
  await assertTreatingDoctor(req.params.id, req.user);
  const items = await listAttachments(req.params.id, { fdi: req.query.fdi });
  res.json({
    success: true,
    data: items,
    meta: {
      maxUploadMB: getMaxUploadMB(),
      allowedTypes: ALLOWED_MIME_TYPES
    }
  });
});

export const downloadPatientAttachment = asyncHandler(async (req, res) => {
  await assertTreatingDoctor(req.params.id, req.user);
  const { doc, filePath } = await getAttachmentForDownload(req.params.id, req.params.attId);
  const isDownload = req.query.download === '1';

  await audit(req, 'ATTACHMENT_DOWNLOADED', 'PatientAttachment', doc._id, {
    attachmentId: String(doc._id),
    mode: isDownload ? 'download' : 'inline'
  });

  const encodedName = encodeURIComponent(doc.originalName);
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodedName}`);

  fs.createReadStream(filePath).pipe(res);
});

export const deletePatientAttachment = asyncHandler(async (req, res) => {
  const result = await removeAttachment(req.params.id, req.params.attId, req.body.reason, req);
  res.json({ success: true, data: result });
});
