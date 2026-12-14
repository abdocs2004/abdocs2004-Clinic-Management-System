import { z } from 'zod';
import { CONTRAST_OPTIONS } from '../config/medicalOrders.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'معرّف غير صالح');

const orderItem = z.object({
  serviceId: objectId,
  options: z.object({
    bodyPart: z.string().trim().max(80).optional(),
    views: z.coerce.number().int().min(1).max(20).optional(),
    contrast: z.enum(CONTRAST_OPTIONS).optional(),
    notes: z.string().trim().max(300).optional(),
  }).optional(),
});

// لا أسعار ولا أسماء من الواجهة: الخدمات بالمعرّف فقط
export const saveDraftSchema = z.object({
  items: z.array(orderItem).max(40, 'الحد الأقصى 40 خدمة في الطلب'),
  priority: z.boolean().optional(),
  clinicalNotes: z.string().trim().max(1000).optional(),
});

export const cancelItemSchema = z.object({
  reason: z.string().trim().min(3, 'سبب الإلغاء مطلوب').max(300),
});
