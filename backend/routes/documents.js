import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { list, file, printed, regeneratePrescription } from '../controllers/documentController.js';

const router = Router();
router.use(authenticate);
router.get('/', can('documents:read'), list);
router.get('/:id/file', validateObjectId('id'), can('documents:read'), file);
router.post('/:id/printed', validateObjectId('id'), can('documents:print'), printed);
router.post('/prescription/:id', validateObjectId('id'), can('documents:regenerate'), regeneratePrescription);
export default router;
