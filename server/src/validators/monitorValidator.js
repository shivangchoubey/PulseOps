import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid monitor ID.');
const statusCodeSchema = z.number().int().min(100).max(599);
const editableFields = {
  name: z.string().trim().min(1).max(100),
  url: z.string().trim().min(1).max(2048),
  type: z.enum(['website', 'api']),
  provider: z.enum(['render', 'vercel', 'railway', 'other']),
  tier: z.enum(['free', 'paid']),
  expectedStatusCodes: z.array(statusCodeSchema).min(1).max(20).refine((codes) => new Set(codes).size === codes.length, {
    message: 'Expected status codes must be unique.',
  }).optional(),
};

export const monitorIdSchema = objectIdSchema;
export const createMonitorSchema = z.object(editableFields).strict();
export const updateMonitorSchema = z.object(editableFields).partial().strict().refine((body) => Object.keys(body).length > 0, {
  message: 'At least one editable monitor field is required.',
});
