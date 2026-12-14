import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { createReport, listReports } from '../controllers/reportController.js';

const createSchema = z.object({
  visitId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'معرّف الزيارة غير صالح'),
  title: z.string().trim().max(120).optional(),
  diagnosis: z.string({ required_error: 'التشخيص مطلوب' }).trim().min(1, 'التشخيص مطلوب').max(3000),
  content: z.string({ required_error: 'نص التقرير مطلوب' }).trim().min(1, 'نص التقرير مطلوب').max(6000),
  recommendations: z.string().trim().max(3000).optional(),
});

const router = Router();
router.use(authenticate);
router.post('/', can('reports:create'), validate({ body: createSchema }), createReport);
router.get('/', can('reports:read'), listReports);
export default router;
