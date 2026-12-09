import { z } from 'zod';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const rideIdParamsSchema = z.object({ id: objectId });

/** zod strips unknown keys, so a client-sent `fare`/`route` is dropped: the server recomputes from Estimate. */
export const createRideSchema = z.object({
  estimateId: objectId,
  paymentMethod: z.enum(['WALLET', 'CASH']).optional().default('WALLET'),
});

export const startSchema = z.object({
  otp: z.preprocess(
    (value) => (value === undefined || value === null ? '' : String(value)),
    z.string().regex(/^\d{4,6}$/, 'OTP must be 4 to 6 digits')
  ),
});

export const cancelSchema = z.object({
  reason: z.string().trim().max(300).optional().default(''),
});

export const ratingSchema = z.object({
  stars: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional().default(''),
});

export const sosSchema = z.object({
  reason: z.string().trim().max(300).optional().default(''),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export default {
  objectId,
  rideIdParamsSchema,
  createRideSchema,
  startSchema,
  cancelSchema,
  ratingSchema,
  sosSchema,
  listQuerySchema,
};
