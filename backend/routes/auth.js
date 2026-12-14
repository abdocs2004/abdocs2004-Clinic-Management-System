import { Router } from 'express';
import { login, me, changePassword } from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, changePasswordSchema } from '../validators/authValidators.js';

const router = Router();
router.post('/login', validate({ body: loginSchema }), login);
router.get('/me', authenticate, me);
router.post('/change-password', authenticate, validate({ body: changePasswordSchema }), changePassword);
export default router;
