import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid incident ID.');
const monitorIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid monitor ID.');

export const incidentIdSchema = objectIdSchema;
export const incidentListQuerySchema = z.object({
  status: z.enum(['OPEN', 'RESOLVED']).optional(),
  monitorId: monitorIdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
}).strict();
