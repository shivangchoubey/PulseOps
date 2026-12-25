import { z } from 'zod';

export const healthCheckHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  before: z.coerce.date().optional(),
}).strict();
