import { z } from 'zod';

/**
 * Esquema de variables de entorno. Si falta algo obligatorio o tiene
 * un formato inválido, la API no arranca (falla rápido y con mensaje claro).
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
  CLAIM_RESPONSE_BUSINESS_DAYS: z.coerce.number().int().positive().default(15),
  ANOMALY_THRESHOLD_PERCENT: z.coerce.number().positive().default(40),
  OUTAGE_NOTICE_HOURS: z.coerce.number().int().positive().default(48),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_PATH: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(5).default(5),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Variables de entorno inválidas: ${details}`);
  }
  return parsed.data;
}
