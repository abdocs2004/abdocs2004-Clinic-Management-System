import { z } from 'zod';
import { PAYMENT_METHODS, WALLET_PROVIDER_KEYS } from '../config/paymentMethods.js';

export const paymentPartSchema = z.object({
  method: z.enum(PAYMENT_METHODS, { errorMap: () => ({ message: 'طريقة الدفع غير صالحة' }) }),
  walletProvider: z.enum(WALLET_PROVIDER_KEYS, { errorMap: () => ({ message: 'المحفظة غير صالحة' }) }).optional(),
  amount: z.coerce.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
  reference: z.string().trim().max(60).optional()
});

const medicationItemSchema = z.object({
  medication: z.string({ required_error: 'اسم الدواء مطلوب' }).trim().min(1, 'اسم الدواء مطلوب').max(160),
  dosage: z.string({ required_error: 'الجرعة مطلوبة' }).min(1, 'الجرعة مطلوبة').max(120),
  frequency: z.string({ required_error: 'التكرار مطلوب' }).min(1, 'التكرار مطلوب').max(120),
  duration: z.string({ required_error: 'المدة مطلوبة' }).min(1, 'المدة مطلوبة').max(120),
  quantity: z.string().max(60).optional(),
  instructions: z.string().max(500).optional()
});

export const createVisitSchema = z.object({
  patientId: z.string({ required_error: 'معرّف المريض مطلوب' }).min(1, 'معرّف المريض مطلوب'),
  specialtyId: z.string({ required_error: 'معرّف التخصص مطلوب' }).min(1, 'معرّف التخصص مطلوب'),
  doctorId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'معرّف الطبيب غير صالح').optional(),
  priority: z.boolean().optional().default(false),
  receptionistNotes: z.string().max(2000, 'ملاحظات الاستقبال يجب ألا تتجاوز 2000 حرف').optional().default(''),
  visitType: z.enum(['CONSULTATION', 'FOLLOW_UP'], { errorMap: () => ({ message: 'نوع الزيارة غير صالح' }) }).optional().default('CONSULTATION'),
  payments: z.array(paymentPartSchema).max(4).optional().default([])
});

// زيارة مريض خارجي: تحاليل أو أشعة بدون كشف (الأسعار من الكتالوج، لا تُرسل من الواجهة)
export const createWalkInVisitSchema = z.object({
  patientId: z.string({ required_error: 'معرّف المريض مطلوب' }).min(1),
  department: z.enum(['LAB', 'RADIOLOGY'], { errorMap: () => ({ message: 'اختر تحاليل أو أشعة' }) }),
  items: z.array(z.object({
    serviceId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'معرّف الخدمة غير صالح'),
    options: z.object({
      bodyPart: z.string().trim().max(80).optional(),
      views: z.coerce.number().int().min(1).max(20).optional(),
      contrast: z.enum(['NONE', 'WITH', 'WITHOUT', 'BOTH']).optional(),
      notes: z.string().trim().max(300).optional(),
    }).optional(),
  })).min(1, 'اختر خدمة واحدة على الأقل').max(40),
  priority: z.boolean().optional().default(false),
  receptionistNotes: z.string().max(2000).optional().default(''),
  payments: z.array(paymentPartSchema).max(4).optional().default([])
});

export const reassignVisitSchema = z.object({
  doctorId: z.string({ required_error: 'معرّف الطبيب مطلوب' }).regex(/^[0-9a-fA-F]{24}$/, 'معرّف الطبيب غير صالح')
});

export const consultationDraftSchema = z.object({
  diagnosis: z.string().max(3000).optional(),
  treatment: z.string().max(3000).optional(),
  medicalNotes: z.string().max(3000).optional(),
  nextVisitDate: z.union([z.string(), z.date()]).optional(),
  noMedicationNeeded: z.boolean().optional(),
  medications: z.array(z.object({
    medication: z.string().max(160).optional(),
    dosage: z.string().max(120).optional(),
    frequency: z.string().max(120).optional(),
    duration: z.string().max(120).optional(),
    quantity: z.string().max(60).optional(),
    instructions: z.string().max(500).optional()
  })).max(50).optional()
});

export const urgentVisitSchema = z.object({
  priority: z.boolean().optional()
});

export const cancelVisitSchema = z.object({
  reason: z.string().max(300, 'سبب الإلغاء يجب ألا يتجاوز 300 حرف').optional().default('')
});

export const consultationSchema = z.object({
  diagnosis: z.string({ required_error: 'التشخيص مطلوب' }).min(1, 'التشخيص مطلوب').max(3000),
  treatment: z.string().max(3000).optional(),
  medicalNotes: z.string().max(3000).optional(),
  nextVisitDate: z.union([z.string(), z.date()]).optional(),
  items: z.array(medicationItemSchema).optional().default([])
});

export const forceCloseVisitSchema = z.object({
  reason: z.string({ required_error: 'سبب الإغلاق مطلوب' }).trim().min(3, 'سبب الإغلاق يجب أن لا يقل عن 3 أحرف').max(300)
});
