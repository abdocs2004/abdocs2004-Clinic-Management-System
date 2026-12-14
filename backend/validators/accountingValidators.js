import { z } from 'zod';

export const reviewShiftSchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export const closeDaySchema = z.object({
  note: z.string().trim().max(300).optional(),
});

export const reopenDaySchema = z.object({
  reason: z.string({ required_error: 'سبب إعادة الفتح مطلوب' }).trim().min(3, 'السبب يجب أن لا يقل عن 3 أحرف').max(300),
});

export const updateBillingConfigSchema = z.object({
  overdueDays: z.coerce.number().int().min(1).max(365).optional(),
  receiptFooter: z.string().trim().max(300).optional(),
});
