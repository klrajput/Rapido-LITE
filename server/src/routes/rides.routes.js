import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { requireRole } from '../middlewares/role.js';
import { validate } from '../middlewares/validate.js';
import { bookingLimiter } from '../middlewares/rateLimit.js';
import {
  rideIdParamsSchema,
  createRideSchema,
  startSchema,
  cancelSchema,
  ratingSchema,
  sosSchema,
  listQuerySchema,
} from '../validators/ride.validators.js';
import {
  create,
  active,
  getById,
  history,
  accept,
  arrived,
  start,
  complete,
  cancel,
  rate,
  share,
  sos,
} from '../controllers/ride.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(requireAuth);

router.post('/', bookingLimiter, requireRole('RIDER'), validate({ body: createRideSchema }), asyncHandler(create));
router.get('/active', asyncHandler(active));
router.get('/', validate({ query: listQuerySchema }), asyncHandler(history));

router.get('/:id', validate({ params: rideIdParamsSchema }), asyncHandler(getById));
router.post('/:id/accept', requireRole('CAPTAIN'), validate({ params: rideIdParamsSchema }), asyncHandler(accept));
router.post('/:id/arrived', requireRole('CAPTAIN'), validate({ params: rideIdParamsSchema }), asyncHandler(arrived));
router.post(
  '/:id/start',
  requireRole('CAPTAIN'),
  validate({ params: rideIdParamsSchema, body: startSchema }),
  asyncHandler(start)
);
router.post('/:id/complete', requireRole('CAPTAIN'), validate({ params: rideIdParamsSchema }), asyncHandler(complete));
router.post(
  '/:id/cancel',
  validate({ params: rideIdParamsSchema, body: cancelSchema }),
  asyncHandler(cancel)
);
router.post(
  '/:id/rating',
  validate({ params: rideIdParamsSchema, body: ratingSchema }),
  asyncHandler(rate)
);
router.post('/:id/share', validate({ params: rideIdParamsSchema }), asyncHandler(share));
router.post(
  '/:id/sos',
  validate({ params: rideIdParamsSchema, body: sosSchema }),
  asyncHandler(sos)
);

export default router;
