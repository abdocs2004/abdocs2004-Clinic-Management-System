import { z } from 'zod';

export const completeRadiologySchema = z.object({
  result: z.string().max(4000).optional()
});
