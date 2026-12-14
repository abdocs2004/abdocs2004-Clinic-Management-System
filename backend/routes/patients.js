import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import {
  listPatients, createPatient, getPatient, updatePatient,
  deactivatePatient, reactivatePatient, getPatientHistory,
  updatePatientClinicalProfile, getPatientTimelineController,
  setPatientDiscount, setStaffRelative, removeStaffRelative, exportPatients
} from '../controllers/patientController.js';
import { createPatientSchema, updatePatientSchema, updateClinicalProfileSchema, setPatientDiscountSchema, staffRelativeSchema } from '../validators/patientValidators.js';
import attachmentRoutes from './attachments.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

const router = Router();

router.use(authenticate);
router.use('/:id/attachments', attachmentRoutes);
router.get('/export.xlsx', can('patients:export'), exportPatients);
router.get('/', can('patients:read'), listPatients);
router.post('/', can('patients:create'), validate({ body: createPatientSchema }), createPatient);
router.get('/:id', validateObjectId('id'), can('patients:read'), getPatient);
router.get('/:id/history', validateObjectId('id'), can('patients:history', 'patients:history-summary'), getPatientHistory);
router.get('/:id/timeline', validateObjectId('id'), can('patients:timeline'), getPatientTimelineController);
router.patch('/:id', validateObjectId('id'), can('patients:update'), validate({ body: updatePatientSchema }), updatePatient);
router.patch('/:id/clinical-profile', validateObjectId('id'), can('patients:clinical-update'), validate({ body: updateClinicalProfileSchema }), updatePatientClinicalProfile);
router.patch('/:id/discount', validateObjectId('id'), can('patients:discount'), validate({ body: setPatientDiscountSchema }), setPatientDiscount);
router.post('/:id/staff-relative', validateObjectId('id'), can('patients:staff-relative'), validate({ body: staffRelativeSchema }), setStaffRelative);
router.delete('/:id/staff-relative', validateObjectId('id'), can('patients:discount'), removeStaffRelative);
router.delete('/:id/permanent', validateObjectId('id'), can('patients:delete'), deleteEntity('patient'));
router.delete('/:id', validateObjectId('id'), can('patients:deactivate'), deactivatePatient);
router.post('/:id/reactivate', validateObjectId('id'), can('patients:reactivate'), reactivatePatient);

export default router;
