import { z } from 'zod';

export const placeSchema = z.object({
  address: z.string().trim().max(200).optional().default(''),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const estimateSchema = z.object({
  pickup: placeSchema,
  drop: placeSchema,
  paymentMethod: z.enum(['WALLET', 'CASH']).optional().default('WALLET'),
});

export default { estimateSchema, placeSchema };
