import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string({ required_error: 'اسم الغرفة مطلوب' }).trim().min(1, 'اسم الغرفة مطلوب').max(60, 'اسم الغرفة يجب ألا يتجاوز 60 حرفًا'),
  code: z.string().trim().max(10, 'رمز الغرفة يجب ألا يتجاوز 10 أحرف').optional()
});

export const updateRoomSchema = z.object({
  name: z.string().trim().min(1, 'اسم الغرفة مطلوب').max(60).optional(),
  code: z.string().trim().max(10).optional(),
  active: z.boolean().optional()
});
