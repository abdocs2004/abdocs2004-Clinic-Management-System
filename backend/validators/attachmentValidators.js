import { z } from 'zod';
import { ATTACHMENT_CATEGORIES } from '../models/PatientAttachment.js';
import { isValidFdi } from '../config/dental.js';

export const uploadAttachmentSchema = z.object({
  category: z.enum(ATTACHMENT_CATEGORIES).optional().default('OTHER'),
  title: z.string({ required_error: 'عنوان المرفق مطلوب' }).trim().min(1, 'عنوان المرفق مطلوب').max(120, 'عنوان المرفق يجب ألا يتجاوز 120 حرفًا'),
  description: z.string().trim().max(300, 'الوصف يجب ألا يتجاوز 300 حرف').optional(),
  visitId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'معرّف الزيارة غير صالح').optional().or(z.literal('')),
  fdi: z.union([z.literal(''), z.coerce.number().int().refine(isValidFdi, { message: 'رقم السن (FDI) غير صالح' })]).optional()
});

export const removeAttachmentSchema = z.object({
  reason: z.string({ required_error: 'سبب الحذف مطلوب' }).trim().min(3, 'سبب الحذف يجب أن لا يقل عن 3 أحرف').max(300)
});
