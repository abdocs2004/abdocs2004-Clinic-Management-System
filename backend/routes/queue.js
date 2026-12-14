import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { urgentVisitSchema, cancelVisitSchema } from '../validators/visitValidators.js';
import { queue, callNext, setUrgent, cancelVisit } from '../controllers/visitController.js';

const router = Router();
router.use(authenticate);
router.get('/', can('visits:queue'), queue);
router.post('/:id/call', validateObjectId('id'), can('visits:call'), callNext);
router.patch('/:id/urgent', validateObjectId('id'), can('visits:urgent'), validate({ body: urgentVisitSchema }), setUrgent);
router.patch('/:id/cancel', validateObjectId('id'), can('visits:cancel'), validate({ body: cancelVisitSchema }), cancelVisit);
export default router;
