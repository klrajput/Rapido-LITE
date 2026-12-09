import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { txQuerySchema } from '../validators/wallet.validators.js';
import { track } from '../controllers/track.controller.js';
import { list as listTransactions } from '../controllers/transaction.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Public read-only trip tracking: the shared page polls this every 3 s (no sockets).
const router = Router();
router.get('/:token', asyncHandler(track));
export default router;

export const transactionsRouter = Router();
transactionsRouter.use(requireAuth);
transactionsRouter.get('/', validate({ query: txQuerySchema }), asyncHandler(listTransactions));
