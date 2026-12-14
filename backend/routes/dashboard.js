import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { dashboard } from '../controllers/visitController.js';

const router = Router();
router.use(authenticate);
router.get('/', can('visits:dashboard'), dashboard);
export default router;
