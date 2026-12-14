import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { listMine, createReferral, updateReferral, removeReferral } from '../controllers/referralController.js';

const base = {
  fullName: z.string({ required_error: 'اسم القريب مطلوب' }).trim().min(2, 'الاسم قصير جدًا').max(120),
  phone: z.string({ required_error: 'رقم الهاتف مطلوب' }).trim().min(5, 'رقم الهاتف غير صالح').max(30),
  relationship: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(200).optional(),
};
const createSchema = z.object(base);
const updateSchema = z.object(base).partial();

const router = Router();
router.use(authenticate);
router.get('/mine', can('referrals:own'), listMine);
router.post('/', can('referrals:own'), validate({ body: createSchema }), createReferral);
router.patch('/:id', validateObjectId('id'), can('referrals:own'), validate({ body: updateSchema }), updateReferral);
router.delete('/:id', validateObjectId('id'), can('referrals:own'), removeReferral);
export default router;
