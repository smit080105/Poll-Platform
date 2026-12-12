import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url()
    .refine((value) => ['postgres:', 'postgresql:'].includes(new URL(value).protocol), {
      message: 'DATABASE_URL must use PostgreSQL.'
    }),
  JWT_SECRET: z.string().min(1),
  JWT_PREVIOUS_SECRETS: z.string().default(''),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  REDIS_URL: z.preprocess((value) => value === '' ? undefined : value, z.string().optional()).refine((value) => {
    if (!value) return true;
    try {
      return ['redis:', 'rediss:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, { message: 'REDIS_URL must be a valid redis:// or rediss:// URL.' }),
  METRICS_TOKEN: z.preprocess((value) => value === '' ? undefined : value, z.string().optional()).refine(
    (value) => !value || Buffer.byteLength(value, 'utf8') >= 32,
    { message: 'METRICS_TOKEN must be at least 32 bytes when configured.' }
  ),
  AUDIT_LOG_RETENTION_DAYS: z.coerce.number().int().min(0).max(3650).default(0),
  DATA_CLEANUP_INTERVAL_HOURS: z.coerce.number().int().min(1).max(168).default(24)
});

export const loadConfig = (environment = process.env) => {
  const parsed = environmentSchema.safeParse(environment);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map(({ path, message }) => `${path.join('.') || 'environment'}: ${message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${problems}`);
  }

  const origins = parsed.data.CLIENT_URL.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (origins.length === 0 || origins.some((origin) => {
    try {
      const url = new URL(origin);
      return !['http:', 'https:'].includes(url.protocol) || url.origin !== origin;
    } catch {
      return true;
    }
  })) {
    throw new Error('Invalid environment configuration: CLIENT_URL must contain comma-separated HTTP(S) origins.');
  }

  return {
    ...parsed.data,
    clientOrigins: origins,
    jwtPreviousSecrets: parsed.data.JWT_PREVIOUS_SECRETS
      .split(',')
      .map((secret) => secret.trim())
      .filter(Boolean)
  };
};
