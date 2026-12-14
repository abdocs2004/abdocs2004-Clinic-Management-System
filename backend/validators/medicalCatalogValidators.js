import { z } from 'zod';
import { DEPARTMENTS, CONTRAST_OPTIONS } from '../config/medicalOrders.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'معرّف غير صالح');
const department = z.enum(DEPARTMENTS, { errorMap: () => ({ message: 'القسم غير صالح' }) });

const attributes = z.object({
  bodyPart: z.string().trim().max(80).optional(),
  views: z.coerce.number().int().min(1).max(20).optional(),
  examKind: z.string().trim().max(80).optional(),
  contrast: z.enum(CONTRAST_OPTIONS).nullable().optional(),
}).partial();

export const createCategorySchema = z.object({
  department,
  code: z.string().trim().toUpperCase().min(2, 'الكود مطلوب').max(20).regex(/^[A-Z0-9_-]+$/, 'الكود: أحرف إنجليزية وأرقام فقط'),
  nameAr: z.string().trim().min(2, 'الاسم مطلوب').max(80),
});

export const updateCategorySchema = z.object({
  nameAr: z.string().trim().min(2).max(80).optional(),
  active: z.boolean().optional(),
  order: z.number().int().min(0).max(1000).optional(),
});

export const createMedicalServiceSchema = z.object({
  department,
  categoryId: objectId,
  code: z.string().trim().toUpperCase().max(30).regex(/^[A-Z0-9_-]*$/, 'الكود: أحرف إنجليزية وأرقام فقط').optional().or(z.literal('')),
  nameAr: z.string().trim().min(2, 'اسم الخدمة مطلوب').max(120),
  price: z.coerce.number().min(0, 'السعر غير صالح').max(10000000),
  active: z.boolean().optional(),
  description: z.string().trim().max(500).optional(),
  attributes: attributes.optional(),
});

export const updateMedicalServiceSchema = z.object({
  categoryId: objectId.optional(),
  nameAr: z.string().trim().min(2).max(120).optional(),
  price: z.coerce.number().min(0).max(10000000).optional(),
  active: z.boolean().optional(),
  description: z.string().trim().max(500).optional(),
  attributes: attributes.optional(),
});

export const importMedicalServicesSchema = z.object({
  department,
  rows: z.array(z.record(z.any())).min(1, 'الملف فارغ').max(2000, 'الحد الأقصى 2000 صف في المرة'),
});
