import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { createSpecialtySchema, updateSpecialtySchema, specialtyStatusSchema } from '../validators/specialtyValidators.js';
import { listSpecialties, createSpecialty, updateSpecialty, setSpecialtyStatus, getSpecialty } from '../controllers/specialtyController.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

const router = Router();
router.use(authenticate);

// Any authenticated staff member needs the list (e.g. the receptionist's
// "select specialty" dropdown when registering a visit).
router.get('/', can('specialties:read'), listSpecialties);
router.get('/:id', validateObjectId('id'), can('specialties:write'), getSpecialty);
router.post('/', can('specialties:write'), validate({ body: createSpecialtySchema }), createSpecialty);
router.put('/:id', validateObjectId('id'), can('specialties:write'), validate({ body: updateSpecialtySchema }), updateSpecialty);
router.patch('/:id/status', validateObjectId('id'), can('specialties:write'), validate({ body: specialtyStatusSchema }), setSpecialtyStatus);

router.delete('/:id', validateObjectId('id'), can('specialties:write'), deleteEntity('specialty'));

export default router;
