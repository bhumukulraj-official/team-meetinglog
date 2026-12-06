import { z } from 'zod';

const isSupportedDatabaseUrl = (value: string): boolean =>
  value.startsWith('postgresql://') ||
  value.startsWith('postgres://') ||
  value.startsWith('pglite://');

const isValidTimeZone = (value: string): boolean => {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ORIGIN: z.string().url('APP_ORIGIN must be a valid URL'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      isSupportedDatabaseUrl,
      'DATABASE_URL must use postgresql://, postgres://, or pglite://',
    ),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters long'),
  CALL_TIME_ZONE: z
    .string()
    .default('Asia/Kolkata')
    .refine(isValidTimeZone, 'CALL_TIME_ZONE must be a valid IANA time zone'),
  CALL_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  CSV_FORMULA_ESCAPE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  EXPORT_STORAGE_DIR: z.string().min(1).default('./exports-data'),
  EXPORT_ENV_PREFIX: z
    .string()
    .regex(/^[a-z0-9_-]{1,32}$/, 'EXPORT_ENV_PREFIX must be alphanumeric/hyphen/underscore')
    .default('dev'),
  EXPORT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  BACKUP_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(7),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  CSP_FRAME_ANCESTORS: z.string().min(1).default("'none'"),
  ALLOW_PREVIEW_ORIGIN: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  GRIEVANCE_CONTACT: z.string().max(300).optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration — ${formatted}`);
  }
  return result.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
