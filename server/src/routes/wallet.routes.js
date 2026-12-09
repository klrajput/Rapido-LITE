import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { topupSchema } from '../validators/wallet.validators.js';
import { getWallet, topup } from '../controllers/wallet.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(requireAuth);
router.get('/', asyncHandler(getWallet));
router.post('/topup', validate({ body: topupSchema }), asyncHandler(topup));
export default router;
