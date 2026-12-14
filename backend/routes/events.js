import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { can } from '../middleware/can.js';
import { addStaffClient } from '../services/realtimeHub.js';

const router = Router();

router.get('/stream', authenticate, can('events:subscribe'), (req, res) => {
  addStaffClient(req, res, req.user._id);
});

export default router;
