import { z } from 'zod';
import { DENTAL_FINDINGS, DENTAL_RESULT_STATUSES, DENTAL_SCOPES, DENTAL_SURFACES, isValidFdi } from '../config/dental.js';

const fdiSchema = z.coerce.number().int().refine(isValidFdi, { message: 'رقم السن (FDI) غير صالح' });

export const setDentitionSchema = z.object({
  mode: z.enum(['PERMANENT', 'PRIMARY'], { errorMap: () => ({ message: 'نوع الأسنان غير صالح' }) }),
});

export const createToothEntrySchema = z
  .object({
    scope: z.enum(DENTAL_SCOPES).optional(),
    fdi: fdiSchema.optional().nullable(),
    surfaces: z.array(z.enum(DENTAL_SURFACES)).max(5).optional(),
    complaint: z.string().trim().max(500).optional().nullable(),
    findings: z.array(z.enum(DENTAL_FINDINGS)).max(8).optional(),
    procedureId: z.string().trim().optional().nullable(),
    procedureCode: z.string().trim().max(80).optional().nullable(),
    procedureName: z.string().trim().max(80).optional().nullable(),
    needsMoreSessions: z.boolean().optional(),
    nextSessionDays: z.coerce.number().int().min(1).max(180).optional().nullable(),
    continuesEntryId: z.string().trim().optional().nullable(),
    abandonOpen: z.boolean().optional(),
    planItemId: z.string().trim().optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .refine(
    (d) => Boolean(d.complaint || (d.findings && d.findings.length > 0) || d.procedureId || d.procedureName || d.continuesEntryId),
    { message: 'يجب إدخال شكوى أو نتيجة فحص أو إجراء واحد على الأقل' }
  );

export const updateToothEntrySchema = z.object({
  complaint: z.string().trim().max(500).optional().nullable(),
  findings: z.array(z.enum(DENTAL_FINDINGS)).max(8).optional(),
  procedureId: z.string().trim().optional().nullable(),
  procedureName: z.string().trim().max(80).optional().nullable(),
  needsMoreSessions: z.boolean().optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const voidToothEntryDoctorSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const voidToothEntryAdminSchema = z.object({
  reason: z.string({ required_error: 'سبب الإلغاء مطلوب' }).trim().min(3, 'سبب الإلغاء يجب أن لا يقل عن 3 أحرف').max(300),
});

export const createDentalProcedureSchema = z.object({
  code: z.string({ required_error: 'الكود مطلوب' }).trim().min(1).max(30).transform((s) => s.toUpperCase()),
  nameAr: z.string({ required_error: 'الاسم بالعربية مطلوب' }).trim().min(1).max(60),
  dentition: z.enum(['PERMANENT', 'PRIMARY', 'BOTH']).default('BOTH'),
  scope: z.enum(DENTAL_SCOPES).default('TOOTH'),
  resultStatus: z.enum(DENTAL_RESULT_STATUSES).default('TREATED'),
  defaultPrice: z.coerce.number().min(0).optional().nullable(),
  active: z.boolean().optional(),
  order: z.coerce.number().int().optional(),
});

export const updateDentalProcedureSchema = z.object({
  nameAr: z.string().trim().min(1).max(60).optional(),
  dentition: z.enum(['PERMANENT', 'PRIMARY', 'BOTH']).optional(),
  scope: z.enum(DENTAL_SCOPES).optional(),
  resultStatus: z.enum(DENTAL_RESULT_STATUSES).optional(),
  defaultPrice: z.coerce.number().min(0).optional().nullable(),
  active: z.boolean().optional(),
  order: z.coerce.number().int().optional(),
});

export const createPlanItemSchema = z.object({
  visitId: z.string().trim().optional().nullable(),
  fdi: fdiSchema.optional().nullable(),
  procedureId: z.string().trim().optional().nullable(),
  procedureName: z.string().trim().max(80).optional(),
  scope: z.enum(DENTAL_SCOPES).optional(),
  surfaces: z.array(z.enum(DENTAL_SURFACES)).max(5).optional(),
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  unitPrice: z.coerce.number().min(0).optional().nullable(),
  phase: z.coerce.number().int().min(1).max(5).optional(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export const updatePlanItemSchema = z.object({
  procedureId: z.string().trim().optional(),
  surfaces: z.array(z.enum(DENTAL_SURFACES)).max(5).optional(),
  quantity: z.coerce.number().int().min(1).max(99).optional(),
  unitPrice: z.coerce.number().min(0).optional(),
  phase: z.coerce.number().int().min(1).max(5).optional(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export const cancelPlanItemSchema = z.object({
  reason: z.string({ required_error: 'سبب الإلغاء مطلوب' }).trim().min(3, 'سبب الإلغاء يجب أن لا يقل عن 3 أحرف').max(300),
});

export const printLogSchema = z.object({
  type: z.enum(['RECORD', 'PLAN']),
});

export const updateClinicProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
  currency: z.string().trim().min(1).max(10).optional(),
});
