import { z } from 'zod';

export const dispenseSchema = z.object({
  itemIds: z.array(z.string()).optional(),
  pharmacyNotes: z.string().max(1000, 'ملاحظات الصيدلية يجب ألا تتجاوز 1000 حرف').optional()
});
