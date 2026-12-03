import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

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

  // Autenticación
  JWT_ACCESS_SECRET: z.string().min(32, 'debe tener al menos 32 caracteres'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: booleanString,
  CONSENT_VERSION: z.string().min(1).default('2026-01'),

  // Reglas de negocio
  CLAIM_RESPONSE_BUSINESS_DAYS: z.coerce.number().int().positive().default(15),
  // Feriados regionales o días no laborables extra (AAAA-MM-DD separados por coma).
  CLAIM_EXTRA_HOLIDAYS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha AAAA-MM-DD'))),
  ANOMALY_THRESHOLD_PERCENT: z.coerce.number().positive().default(40),
  OUTAGE_NOTICE_HOURS: z.coerce.number().int().positive().default(48),

  // Archivos
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_PATH: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(5).default(5),
  // S3 compatible (MinIO en Docker, AWS S3 u otro en producción).
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('aquagest-fotos'),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: booleanString,

  // Notificaciones
  // Si se dejan vacías, la API genera claves VAPID al primer arranque y las
  // guarda en la BD (tabla system_settings).
  VAPID_PUBLIC_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  VAPID_PRIVATE_KEY: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  VAPID_SUBJECT: z.string().default('mailto:soporte@example.com'),
  // Adaptador de WhatsApp simulado: solo registra en el log lo que enviaría.
  WHATSAPP_ENABLED: booleanString,

  // Tareas periódicas (estados de cortes y reintentos de avisos).
  SCHEDULER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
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
