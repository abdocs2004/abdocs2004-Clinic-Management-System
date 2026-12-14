import { z } from 'zod';

export const createSpecialtySchema = z.object({
  name: z.string({ required_error: 'اسم التخصص مطلوب' }).trim().min(1, 'اسم التخصص مطلوب').max(120),
  code: z.string({ required_error: 'رمز التخصص مطلوب' }).trim().min(1, 'رمز التخصص مطلوب').max(20),
  description: z.string().max(500).optional(),
  queuePrefix: z.string().trim().max(3, 'رمز الطابور يجب ألا يتجاوز 3 أحرف').optional(),
  uiProfile: z.enum(['GENERAL', 'DENTAL']).optional()
});

export const updateSpecialtySchema = z.object({
  name: z.string().trim().min(1, 'اسم التخصص مطلوب').max(120).optional(),
  code: z.string().trim().min(1, 'رمز التخصص مطلوب').max(20).optional(),
  description: z.string().max(500).optional(),
  queuePrefix: z.string().trim().max(3, 'رمز الطابور يجب ألا يتجاوز 3 أحرف').optional(),
  uiProfile: z.enum(['GENERAL', 'DENTAL']).optional()
});

export const specialtyStatusSchema = z.object({
  active: z.boolean().optional()
});
