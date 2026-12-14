import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string({ required_error: 'البريد الإلكتروني مطلوب' }).trim().min(1, 'البريد الإلكتروني مطلوب'),
  password: z.string({ required_error: 'كلمة المرور مطلوبة' }).min(1, 'كلمة المرور مطلوبة')
});

export const changePasswordSchema = z.object({
  currentPassword: z.string({ required_error: 'كلمة المرور الحالية مطلوبة' }).min(1, 'كلمة المرور الحالية مطلوبة'),
  newPassword: z.string({ required_error: 'كلمة المرور الجديدة مطلوبة' }).min(8, 'كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف')
});
