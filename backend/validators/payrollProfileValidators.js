import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'معرّف غير صالح');

export const createCompensationProfileSchema = z.object({
  doctor: objectId,
  effectiveFrom: z.string().min(1, 'تاريخ السريان مطلوب'),
  baseSalaryCents: z.number().int('الراتب الأساسي يجب أن يكون عددًا صحيحًا').min(0).default(0),
  profitPercentBp: z.number().int('النسبة يجب أن تكون عددًا صحيحًا بالنقاط الأساسية').min(0, 'النسبة لا تقل عن 0').max(10000, 'النسبة لا تزيد عن 100%').default(0),
  notes: z.string().trim().max(300).optional(),
});

export const updateCompensationProfileSchema = createCompensationProfileSchema.partial().omit({ doctor: true });

export const createAdjustmentSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'صيغة الشهر يجب أن تكون YYYY-MM'),
  doctor: objectId,
  type: z.enum(['ADVANCE', 'PENALTY', 'BONUS']),
  amountCents: z.number().int('المبلغ يجب أن يكون عددًا صحيحًا').min(1, 'المبلغ يجب أن يكون أكبر من 0'),
  reason: z.string().trim().min(2, 'السبب مطلوب').max(300),
});

export const reopenPeriodSchema = z.object({
  reason: z.string().trim().min(3, 'سبب إعادة الفتح مطلوب').max(300),
});

export const payStatementSchema = z.object({
  amountCents: z.number().int('المبلغ يجب أن يكون عددًا صحيحًا').min(1, 'المبلغ يجب أن يكون أكبر من 0'),
  idempotencyKey: z.string().trim().min(4).max(80).optional(),
});
