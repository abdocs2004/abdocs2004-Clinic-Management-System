import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { optionalResultFile } from '../middleware/resultUpload.js';
import { completeLabSchema } from '../validators/labValidators.js';
import {
  listRequests, labDashboard, startTest, completeTest, requestsForVisit, requestsForPatient
} from '../controllers/labController.js';

// الطلبات تُنشأ من أوامر الخدمات الطبية (routes/medicalOrders.js) وتظهر هنا بعد الدفع فقط.
const router = Router();
router.use(authenticate);

router.get('/', can('lab:list'), listRequests);
router.get('/dashboard', can('lab:dashboard'), labDashboard);
router.get('/visit/:visitId', validateObjectId('visitId'), can('lab:read-visit'), requestsForVisit);
router.get('/patient/:patientId', validateObjectId('patientId'), can('lab:read-patient'), requestsForPatient);
router.patch('/:id/start', validateObjectId('id'), can('lab:process'), startTest);
router.patch('/:id/complete', validateObjectId('id'), can('lab:process'), optionalResultFile, validate({ body: completeLabSchema }), completeTest);

export default router;
