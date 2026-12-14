import multer from 'multer';
import { ApiError } from '../utils/apiError.js';
import { getMaxUploadMB } from '../services/attachmentService.js';

// رفع ملف نتيجة اختياري (حقل file) مع حقول نصية في نفس الطلب (multipart)
export const optionalResultFile = (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  const maxMB = getMaxUploadMB();
  multer({ storage: multer.memoryStorage(), limits: { fileSize: maxMB * 1024 * 1024, files: 1 } }).single('file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(413, `حجم الملف يتجاوز الحد المسموح (${maxMB} MB)`));
    }
    return next(err instanceof multer.MulterError ? new ApiError(400, `خطأ في رفع الملف: ${err.message}`) : err);
  });
};
