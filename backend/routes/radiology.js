import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { optionalResultFile } from '../middleware/resultUpload.js';
import { completeRadiologySchema } from '../validators/radiologyValidators.js';
import {
  listRequests, radiologyDashboard, startExamination, completeExamination, requestsForVisit, requestsForPatient
} from '../controllers/radiologyController.js';

// الطلبات تُنشأ من أوامر الخدمات الطبية (routes/medicalOrders.js) وتظهر هنا بعد الدفع فقط.
const router = Router();
router.use(authenticate);

router.get('/', can('radiology:list'), listRequests);
router.get('/dashboard', can('radiology:dashboard'), radiologyDashboard);
router.get('/visit/:visitId', validateObjectId('visitId'), can('radiology:read-visit'), requestsForVisit);
router.get('/patient/:patientId', validateObjectId('patientId'), can('radiology:read-patient'), requestsForPatient);
router.patch('/:id/start', validateObjectId('id'), can('radiology:process'), startExamination);
router.patch('/:id/complete', validateObjectId('id'), can('radiology:process'), optionalResultFile, validate({ body: completeRadiologySchema }), completeExamination);

export default router;
