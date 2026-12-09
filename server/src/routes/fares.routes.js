import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { requireRole } from '../middlewares/role.js';
import { validate } from '../middlewares/validate.js';
import { bookingLimiter } from '../middlewares/rateLimit.js';
import { estimateSchema } from '../validators/fare.validators.js';
import { estimate } from '../controllers/fare.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.post(
  '/estimate',
  bookingLimiter,
  requireAuth,
  requireRole('RIDER'),
  validate({ body: estimateSchema }),
  asyncHandler(estimate)
);
export default router;
