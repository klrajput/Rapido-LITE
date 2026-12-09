import { z } from 'zod';

export const settingsPatchSchema = z
  .object({
    baseFare: z.coerce.number().int().min(0).max(100000),
    perKm: z.coerce.number().int().min(0).max(100000),
    perMin: z.coerce.number().int().min(0).max(100000),
    minFare: z.coerce.number().int().min(0).max(100000),
    captainSharePct: z.coerce.number().int().min(0).max(100),
    surgeCap: z.coerce.number().min(1).max(10),
    cancelFee: z.coerce.number().int().min(0).max(100000),
    serviceCenter: z.object({
      lat: z.coerce.number().min(-90).max(90),
      lng: z.coerce.number().min(-180).max(180),
    }),
    serviceRadiusM: z.coerce.number().int().min(500).max(200000),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one setting is required' });

export const patchCaptainSchema = z.object({
  approved: z.boolean().optional(),
  isActive: z.boolean().optional(),
  block: z.boolean().optional(),
  // Force a status (used by the race proof to keep exactly one free captain).
  status: z.enum(['ONLINE', 'OFFLINE']).optional(),
});

export default { settingsPatchSchema, patchCaptainSchema };
