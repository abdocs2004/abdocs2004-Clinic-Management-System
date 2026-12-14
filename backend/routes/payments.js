import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { getPayments, getWalletProviders } from '../controllers/paymentController.js';

const router = Router();
router.use(authenticate);
router.get('/wallet-providers', can('payments:list', 'payments:create'), getWalletProviders);
router.get('/', can('payments:list'), getPayments);
export default router;
