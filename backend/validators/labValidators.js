import { z } from 'zod';

export const completeLabSchema = z.object({
  result: z.string().max(4000).optional()
});
