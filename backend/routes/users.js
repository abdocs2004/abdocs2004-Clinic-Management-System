import { Router } from 'express';
import { createUser, listUsers, setUserActive, resetPassword } from '../controllers/userController.js';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { validate } from '../middleware/validate.js';
import { createUserSchema, statusSchema, resetPasswordSchema } from '../validators/adminValidators.js';

// Legacy path kept for backward compatibility with existing integrations;
// functionally identical to /api/v1/admin/users. Both are ADMIN-only.
const router = Router();
router.use(authenticate, can('users:manage'));
router.get('/', listUsers);
router.post('/', validate({ body: createUserSchema }), createUser);
router.patch('/:id/status', validateObjectId('id'), validate({ body: statusSchema }), setUserActive);
router.patch('/:id/reset-password', validateObjectId('id'), validate({ body: resetPasswordSchema }), resetPassword);

export default router;
