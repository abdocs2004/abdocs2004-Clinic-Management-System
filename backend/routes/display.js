import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getDisplayState, streamDisplay } from '../controllers/displayController.js';
import { getDisplayPlaylist, streamDisplayMediaFile } from '../controllers/displayMediaController.js';

const router = Router();

const displayLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false
});

const mediaFileLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false
});

router.get('/state', displayLimiter, getDisplayState);
router.get('/stream', displayLimiter, streamDisplay);
router.get('/media/playlist', displayLimiter, getDisplayPlaylist);
router.get('/media/file/:id', mediaFileLimiter, streamDisplayMediaFile);
router.head('/media/file/:id', mediaFileLimiter, streamDisplayMediaFile);

export default router;
