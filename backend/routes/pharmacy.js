import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { dispenseSchema } from '../validators/prescriptionValidators.js';
import { pending, searchPatients, prescriptionsForPatient, getPrescription, dispense } from '../controllers/prescriptionController.js';

const router = Router();
router.use(authenticate);
router.get('/pending', can('prescriptions:dispense'), pending);
router.get('/search', can('prescriptions:search-patients'), searchPatients);
router.get('/patients/:patientId', validateObjectId('patientId'), can('prescriptions:dispense'), prescriptionsForPatient);
router.get('/:id', validateObjectId('id'), can('prescriptions:dispense'), getPrescription);
router.patch('/:id/dispense', validateObjectId('id'), can('prescriptions:dispense'), validate({ body: dispenseSchema }), dispense);
export default router;
