import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { createWalkInVisitSchema, createVisitSchema, urgentVisitSchema, cancelVisitSchema, consultationSchema, reassignVisitSchema, consultationDraftSchema } from '../validators/visitValidators.js';
import {
  createVisit, createWalkInVisit, doctorsLoad, queue, listTodayVisits, callNext, recallVisit, postponeVisit, reassignVisit, doctorCallNext,
  setUrgent, cancelVisit, startConsultation, visitDetails, completeConsultation, dashboard,
  saveConsultationDraft, getConsultationDraft, visitPricing
} from '../controllers/visitController.js';

const router = Router();
router.use(authenticate);

router.get('/dashboard', can('visits:dashboard'), dashboard);
router.get('/doctors-load', can('visits:create'), doctorsLoad);
router.get('/pricing', can('visits:pricing'), visitPricing);
router.get('/queue', can('visits:queue'), queue);
router.get('/today', can('visits:today'), listTodayVisits);
router.post('/call-next', can('visits:call-next'), doctorCallNext);

router.post('/', can('visits:create'), validate({ body: createVisitSchema }), createVisit);
router.post('/walk-in', can('visits:create'), validate({ body: createWalkInVisitSchema }), createWalkInVisit);
router.post('/:id/call', validateObjectId('id'), can('visits:call'), callNext);
router.post('/:id/recall', validateObjectId('id'), can('visits:recall'), recallVisit);
router.post('/:id/postpone', validateObjectId('id'), can('visits:postpone'), postponeVisit);
router.patch('/:id/reassign', validateObjectId('id'), can('visits:reassign'), validate({ body: reassignVisitSchema }), reassignVisit);
router.patch('/:id/urgent', validateObjectId('id'), can('visits:urgent'), validate({ body: urgentVisitSchema }), setUrgent);
router.patch('/:id/cancel', validateObjectId('id'), can('visits:cancel'), validate({ body: cancelVisitSchema }), cancelVisit);
router.post('/:id/start', validateObjectId('id'), can('visits:start'), startConsultation);
router.get('/:id', validateObjectId('id'), can('visits:read'), visitDetails);
router.patch('/:id/consultation', validateObjectId('id'), can('visits:consult'), validate({ body: consultationSchema }), completeConsultation);
router.put('/:id/consultation-draft', validateObjectId('id'), can('visits:draft'), validate({ body: consultationDraftSchema }), saveConsultationDraft);
router.get('/:id/consultation-draft', validateObjectId('id'), can('visits:draft'), getConsultationDraft);

export default router;
