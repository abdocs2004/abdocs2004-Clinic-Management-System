import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { saveDraftSchema, cancelItemSchema } from '../validators/medicalOrderValidators.js';
import { getVisitOrders, putDraft, getPending, postInvoice, postCancelItem } from '../controllers/medicalOrderController.js';

const router = Router();
router.use(authenticate);

router.get('/pending-payment', can('medicalOrders:pending'), getPending);
router.get('/visit/:visitId', validateObjectId('visitId'), can('medicalOrders:read-visit'), getVisitOrders);
router.put('/visit/:visitId/draft', validateObjectId('visitId'), can('medicalOrders:draft'), validate({ body: saveDraftSchema }), putDraft);
router.post('/:id/invoice', validateObjectId('id'), can('medicalOrders:invoice'), postInvoice);
router.post('/items/:department/:itemId/cancel', validateObjectId('itemId'), can('medicalOrders:cancel'), validate({ body: cancelItemSchema }), postCancelItem);

export default router;
