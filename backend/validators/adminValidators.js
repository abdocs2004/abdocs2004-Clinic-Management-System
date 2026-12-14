import { z } from 'zod';
import { USER_ROLES } from '../models/User.js';

export const createDoctorSchema = z.object({
  name: z.string({ required_error: 'الاسم مطلوب' }).trim().min(1, 'الاسم مطلوب').max(120),
  email: z.string({ required_error: 'البريد الإلكتروني مطلوب' }).trim().email('البريد الإلكتروني غير صالح'),
  password: z.string({ required_error: 'كلمة المرور مطلوبة' }).min(8, 'كلمة المرور يجب أن لا تقل عن 8 أحرف'),
  specialty: z.string({ required_error: 'التخصص مطلوب' }).min(1, 'التخصص مطلوب'),
  roomId: z.string().nullable().optional(),
  referralDiscountPercent: z.coerce.number().min(0).max(100).optional()
});

export const updateDoctorSchema = z.object({
  name: z.string().trim().min(1, 'الاسم مطلوب').max(120).optional(),
  email: z.string().trim().email('البريد الإلكتروني غير صالح').optional(),
  specialty: z.string().min(1).optional(),
  roomId: z.string().nullable().optional(),
  referralDiscountPercent: z.coerce.number().min(0, 'النسبة لا تقل عن 0').max(100, 'النسبة لا تزيد عن 100').optional()
});

export const statusSchema = z.object({
  active: z.boolean().optional()
});

export const resetPasswordSchema = z.object({
  password: z.string({ required_error: 'كلمة المرور الجديدة مطلوبة' }).min(8, 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف')
});

export const createUserSchema = z.object({
  name: z.string({ required_error: 'الاسم مطلوب' }).trim().min(1, 'الاسم مطلوب').max(120),
  email: z.string({ required_error: 'البريد الإلكتروني مطلوب' }).trim().email('البريد الإلكتروني غير صالح'),
  password: z.string({ required_error: 'كلمة المرور مطلوبة' }).min(8, 'كلمة المرور يجب أن لا تقل عن 8 أحرف'),
  role: z.enum(USER_ROLES, { errorMap: () => ({ message: 'الدور غير صالح' }) }),
  specialty: z.string().optional(),
  referralDiscountPercent: z.coerce.number().min(0, 'نسبة الخصم من 0 إلى 100').max(100, 'نسبة الخصم من 0 إلى 100').optional()
}).refine((data) => data.role !== 'DOCTOR' || Boolean(data.specialty), {
  message: 'حساب الطبيب يتطلب تحديد التخصص',
  path: ['specialty']
});

export const updateDisplaySettingsSchema = z.object({
  clinicName: z.string({ required_error: 'اسم العيادة مطلوب' }).trim().min(1, 'اسم العيادة مطلوب').max(80, 'اسم العيادة يجب ألا يتجاوز 80 حرفًا')
});

export const updateBackupConfigSchema = z.object({
  enabled: z.boolean().optional(),
  times: z
    .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'صيغة الوقت يجب أن تكون HH:mm'))
    .min(1, 'يجب تحديد موعد واحد على الأقل')
    .max(4, 'الحد الأقصى 4 مواعيد يوميًا')
    .optional(),
  retention: z
    .object({
      daily: z.number().int().min(1).max(90),
      weekly: z.number().int().min(1).max(52),
      monthly: z.number().int().min(1).max(36),
    })
    .optional(),
  encrypt: z.boolean().optional(),
  extraDir: z.string().trim().max(500).optional(),
  includeDisplayMedia: z.boolean().optional(),
});

export const testExtraDirSchema = z.object({
  extraDir: z.string().trim().max(500),
});

const dateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'صيغة التاريخ يجب أن تكون YYYY-MM-DD').nullable().optional();

export const createDisplayMediaSchema = z.object({
  title: z.string({ required_error: 'العنوان مطلوب' }).trim().min(1, 'العنوان مطلوب').max(80, 'العنوان يجب ألا يتجاوز 80 حرفًا'),
  durationSec: z.coerce.number().int().min(3).max(120).optional(),
  enabled: z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]).optional(),
  activeFrom: dateStrSchema,
  activeTo: dateStrSchema,
});

export const updateDisplayMediaSchema = z.object({
  title: z.string().trim().min(1, 'العنوان مطلوب').max(80).optional(),
  durationSec: z.coerce.number().int().min(3).max(120).optional(),
  enabled: z.boolean().optional(),
  activeFrom: dateStrSchema,
  activeTo: dateStrSchema,
});

export const reorderDisplayMediaSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, 'قائمة المعرّفات مطلوبة'),
});

export const updateDisplayConfigSchema = z.object({
  fit: z.enum(['contain', 'cover']).optional(),
  showWaitingCounts: z.boolean().optional(),
  idleMessage: z.string().trim().max(120).optional(),
  callsSide: z.enum(['right', 'left']).optional(),
  // مدة تشغيل كل فيديو (بالدقائق) قبل الانتقال للتالي؛ يُعاد الفيديو القصير تلقائيًا
  videoSlotMinutes: z.number().int().min(1).max(60).optional(),
  // مدة عرض معرض الصور المتحرك بين الفيديوهات (0 = لا تُعرض الصور مع وجود فيديوهات)
  imageBlockMinutes: z.number().int().min(0).max(60).optional(),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(1, 'الاسم مطلوب').max(120).optional(),
  email: z.string().trim().email('البريد الإلكتروني غير صالح').optional(),
  referralDiscountPercent: z.coerce.number().min(0, 'نسبة الخصم من 0 إلى 100').max(100, 'نسبة الخصم من 0 إلى 100').optional()
});
