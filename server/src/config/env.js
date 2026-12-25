import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
  MONGODB_URI: z.string().trim().min(1).optional(),
  JWT_SECRET: z.string().min(32),
  HEALTH_CHECK_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
});

export function loadEnv(source = process.env) {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const invalidKeys = result.error.issues
      .map((issue) => issue.path.join('.') || 'environment')
      .join(', ');
    throw new Error(`Invalid environment configuration: ${invalidKeys}`);
  }

  return result.data;
}
