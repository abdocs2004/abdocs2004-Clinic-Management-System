import { z } from 'zod';

const emergencyContactSchema = z.object({
  name: z.string().max(120, 'اسم جهة الطوارئ يجب ألا يتجاوز 120 حرفًا').optional(),
  phone: z.string().max(40, 'هاتف جهة الطوارئ يجب ألا يتجاوز 40 حرفًا').optional(),
  relationship: z.string().max(60, 'صلة القرابة يجب ألا تتجاوز 60 حرفًا').optional()
}).optional();

const messagingConsentSchema = z.object({
  granted: z.boolean().optional(),
  channel: z.enum(['NONE', 'WHATSAPP', 'SMS']).optional()
}).optional();

const validPastOrTodayDate = (val) => {
  if (!val) return true;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return false;
  return d <= new Date();
};

export const createPatientSchema = z.object({
  fullName: z.string({ required_error: 'الاسم الكامل مطلوب' }).trim().min(1, 'الاسم الكامل مطلوب').max(120, 'الاسم الكامل يجب ألا يتجاوز 120 حرفًا'),
  phone: z.string({ required_error: 'رقم الهاتف مطلوب' }).trim().min(1, 'رقم الهاتف مطلوب'),
  age: z.coerce.number().min(0, 'العمر يجب أن يكون 0 أو أكثر').max(130, 'العمر يجب ألا يتجاوز 130').optional(),
  dateOfBirth: z.union([z.string(), z.date()]).refine(validPastOrTodayDate, 'تاريخ الميلاد لا يمكن أن يكون في المستقبل').optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  address: z.string().trim().max(300, 'العنوان يجب ألا يتجاوز 300 حرف').optional(),
  emergencyContact: emergencyContactSchema,
  medicalNotes: z.string().max(2000, 'الملاحظات الطبية يجب ألا تتجاوز 2000 حرف').optional(),
  messagingConsent: messagingConsentSchema,
  discountPercent: z.coerce.number().min(0, 'نسبة الخصم من 0 إلى 100').max(100, 'نسبة الخصم من 0 إلى 100').optional(),
  discountNote: z.string().trim().max(200).optional(),
  confirmDuplicate: z.boolean().optional()
}).refine((data) => data.age !== undefined || Boolean(data.dateOfBirth), {
  message: 'العمر أو تاريخ الميلاد مطلوب',
  path: ['age']
});

export const updatePatientSchema = z.object({
  fullName: z.string().trim().min(1, 'الاسم الكامل مطلوب').max(120, 'الاسم الكامل يجب ألا يتجاوز 120 حرفًا').optional(),
  phone: z.string().trim().min(1, 'رقم الهاتف مطلوب').optional(),
  age: z.coerce.number().min(0, 'العمر يجب أن يكون 0 أو أكثر').max(130, 'العمر يجب ألا يتجاوز 130').optional(),
  dateOfBirth: z.union([z.string(), z.date()]).refine(validPastOrTodayDate, 'تاريخ الميلاد لا يمكن أن يكون في المستقبل').optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  address: z.string().trim().max(300).optional(),
  emergencyContact: emergencyContactSchema,
  medicalNotes: z.string().max(2000).optional(),
  messagingConsent: messagingConsentSchema,
  confirmDuplicate: z.boolean().optional()
});

export const updateClinicalProfileSchema = z.object({
  bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullable().optional(),
  allergies: z.array(z.object({
    name: z.string().trim().min(1, 'اسم الحساسية مطلوب').max(100),
    reaction: z.string().trim().max(200).optional(),
    severity: z.enum(['MILD', 'MODERATE', 'SEVERE']).optional()
  })).max(30, 'الحد الأقصى للحساسية هو 30 عنصرًا').optional(),
  chronicConditions: z.array(z.object({
    name: z.string().trim().min(1, 'اسم المرض المزمن مطلوب').max(120),
    notes: z.string().trim().max(300).optional()
  })).max(30, 'الحد الأقصى للأمراض المزمنة هو 30 عنصرًا').optional(),
  currentMedications: z.array(z.object({
    name: z.string().trim().min(1, 'اسم الدواء مطلوب').max(120),
    dose: z.string().trim().max(100).optional(),
    notes: z.string().trim().max(200).optional()
  })).max(40, 'الحد الأقصى للأدوية المستمرة هو 40 عنصرًا').optional()
});

export const setPatientDiscountSchema = z.object({
  discountPercent: z.coerce.number({ invalid_type_error: 'نسبة الخصم غير صحيحة' }).min(0, 'نسبة الخصم من 0 إلى 100').max(100, 'نسبة الخصم من 0 إلى 100'),
  discountNote: z.string().trim().max(200).optional().default('')
});

export const staffRelativeSchema = z.object({
  relationship: z.string().trim().max(60).optional().default(''),
  employeeId: z.string().regex(/^[a-f\d]{24}$/i, 'معرّف الموظف غير صحيح').optional()
});
