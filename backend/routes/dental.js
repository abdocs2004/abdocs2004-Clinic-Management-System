import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import {
  createDentalProcedureSchema,
  createToothEntrySchema,
  setDentitionSchema,
  updateDentalProcedureSchema,
  updateToothEntrySchema,
  voidToothEntryAdminSchema,
  voidToothEntryDoctorSchema,
  createPlanItemSchema,
  updatePlanItemSchema,
  cancelPlanItemSchema,
  printLogSchema,
  updateClinicProfileSchema,
} from '../validators/dentalValidators.js';
import {
  createDentalProcedure,
  deleteVisitDentalEntry,
  getPatientDentalChart,
  getPatientToothHistory,
  getVisitDentalEntries,
  listDentalProcedures,
  patchVisitDentalEntry,
  postAdminVoidDentalEntry,
  postVisitDentalEntry,
  putPatientDentition,
  updateDentalProcedure,
  getPatientDentalPlan,
  postPatientDentalPlanItem,
  patchPatientDentalPlanItem,
  postCancelPatientDentalPlanItem,
  getDentalOpenTreatments,
  postDentalPrintLog,
  getClinicProfile,
  patchAdminClinicProfile,
} from '../controllers/dentalController.js';
import { deleteEntity } from '../controllers/entityDeleteController.js';

const router = Router();
router.use(authenticate);

// Patient dental chart & tooth history
router.get('/patients/:id/dental/chart', validateObjectId('id'), can('dental:read'), getPatientDentalChart);
router.put('/patients/:id/dental/dentition', validateObjectId('id'), can('dental:write'), validate({ body: setDentitionSchema }), putPatientDentition);
router.get('/patients/:id/dental/teeth/:fdi/history', validateObjectId('id'), can('dental:read'), getPatientToothHistory);

// Visit dental entries
router.get('/visits/:visitId/dental-entries', validateObjectId('visitId'), can('dental:read'), getVisitDentalEntries);
router.post('/visits/:visitId/dental-entries', validateObjectId('visitId'), can('dental:write'), validate({ body: createToothEntrySchema }), postVisitDentalEntry);
router.patch('/visits/:visitId/dental-entries/:entryId', validateObjectId('visitId'), can('dental:write'), validate({ body: updateToothEntrySchema }), patchVisitDentalEntry);
router.delete('/visits/:visitId/dental-entries/:entryId', validateObjectId('visitId'), can('dental:write'), validate({ body: voidToothEntryDoctorSchema }), deleteVisitDentalEntry);

// Admin void after completion
router.post('/dental-entries/:id/void', validateObjectId('id'), can('dental:void-admin'), validate({ body: voidToothEntryAdminSchema }), postAdminVoidDentalEntry);

// Dental procedures catalog
router.get('/dental-procedures', can('dental-procedures:read'), listDentalProcedures);
router.post('/dental-procedures', can('dental-procedures:write'), validate({ body: createDentalProcedureSchema }), createDentalProcedure);
router.patch('/dental-procedures/:id', validateObjectId('id'), can('dental-procedures:write'), validate({ body: updateDentalProcedureSchema }), updateDentalProcedure);
router.delete('/dental-procedures/:id', validateObjectId('id'), can('dental-procedures:write'), deleteEntity('dentalProcedure'));

// Treatment plan, open treatments, print log, and clinic profile
router.get('/patients/:id/dental/plan', validateObjectId('id'), can('dental-plan:read'), getPatientDentalPlan);
router.post('/patients/:id/dental/plan', validateObjectId('id'), can('dental-plan:write'), validate({ body: createPlanItemSchema }), postPatientDentalPlanItem);
router.patch('/patients/:id/dental/plan/:itemId', validateObjectId('id'), can('dental-plan:write'), validate({ body: updatePlanItemSchema }), patchPatientDentalPlanItem);
router.post('/patients/:id/dental/plan/:itemId/cancel', validateObjectId('id'), can('dental-plan:write'), validate({ body: cancelPlanItemSchema }), postCancelPatientDentalPlanItem);

router.get('/dental/open-treatments', can('dental:open-treatments'), getDentalOpenTreatments);
router.post('/patients/:id/dental/print-log', validateObjectId('id'), can('dental:print'), validate({ body: printLogSchema }), postDentalPrintLog);

router.get('/clinic/profile', can('clinic:read'), getClinicProfile);
router.patch('/admin/clinic/profile', can('clinic:write'), validate({ body: updateClinicProfileSchema }), patchAdminClinicProfile);

export default router;
