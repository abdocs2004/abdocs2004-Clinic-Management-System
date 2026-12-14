import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { ApiError } from '../utils/apiError.js';
import { getMaxUploadMB } from '../services/attachmentService.js';
import { uploadAttachmentSchema, removeAttachmentSchema } from '../validators/attachmentValidators.js';
import {
  uploadPatientAttachment,
  listPatientAttachments,
  downloadPatientAttachment,
  deletePatientAttachment
} from '../controllers/attachmentController.js';

const router = Router({ mergeParams: true });

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => String(req.user?._id || req.ip),
  standardHeaders: true,
  legacyHeaders: false
});

const uploadMiddleware = (req, res, next) => {
  const maxMB = getMaxUploadMB();
  const handler = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMB * 1024 * 1024, files: 1 }
  }).single('file');

  handler(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new ApiError(413, `حجم الملف يتجاوز الحد المسموح (${maxMB} MB)`));
      }
      return next(new ApiError(400, `خطأ في رفع الملف: ${err.message}`));
    }
    return next(err);
  });
};

router.use(authenticate, validateObjectId('id'));

router.post(
  '/',
  can('attachments:upload'),
  uploadLimiter,
  uploadMiddleware,
  validate({ body: uploadAttachmentSchema }),
  uploadPatientAttachment
);

router.get('/', can('attachments:read'), listPatientAttachments);
router.get('/:attId/download', validateObjectId('attId'), can('attachments:read'), downloadPatientAttachment);
router.delete('/:attId', validateObjectId('attId'), can('attachments:remove'), validate({ body: removeAttachmentSchema }), deletePatientAttachment);

export default router;
