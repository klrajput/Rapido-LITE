import { z } from 'zod';
import { objectId } from './ride.validators.js';

export const topupSchema = z.object({
  amountPaise: z.coerce.number().int().min(1).max(100000),
});

export const txQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  rideId: objectId.optional(),
  userId: objectId.optional(),
});

export default { topupSchema, txQuerySchema };
