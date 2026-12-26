import { z } from 'zod';

const booleanFromEnv = z.union([z.boolean(), z.string()]).transform((val, ctx): boolean => {
  if (typeof val === 'boolean') {
    return val;
  }
  const normalized = val.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  ctx.addIssue({
    code: 'custom',
    message: `Invalid boolean value "${val}" (expected "true" or "false")`,
  });
  return z.NEVER;
});

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined));

function isPlaceholderSecret(value: string): boolean {
  return value.toLowerCase().startsWith('change-me');
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    APP_MODE: z.enum(['api', 'worker', 'all']).default('all'),
    PORT: z.coerce.number().int().positive().default(3001),
    APP_NAME: z.string().default('nestjs-starter'),
    APP_VERSION: z.string().default('2.0.0'),

    /** Number of trusted reverse-proxy hops (disabled unless explicitly configured). */
    TRUST_PROXY: z.coerce.number().int().min(0).optional(),

    CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
    API_PREFIX: z
      .string()
      .trim()
      .regex(/^\/?(?:[\w-]+\/)*[\w-]*$/)
      .default('')
      .transform((v) => v.replace(/^\/+|\/+$/g, '')),
    COOKIE_SAMESITE: z.enum(['strict', 'lax', 'none']).optional(),

    SWAGGER_ENABLED: booleanFromEnv.optional(),

    FEATURE_PRISMA: booleanFromEnv.default(false),
    FEATURE_REDIS: booleanFromEnv.default(false),
    FEATURE_BULLMQ: booleanFromEnv.default(false),
    FEATURE_AUTH: booleanFromEnv.default(false),
    FEATURE_GUEST: booleanFromEnv.default(false),
    FEATURE_STORAGE: booleanFromEnv.default(false),

    /** Pooled connection URL (recommended for Neon Postgres runtime queries). */
    DATABASE_URL: optionalNonEmpty,
    /** Direct unpooled connection URL (recommended for Neon Postgres migrations). */
    DIRECT_URL: optionalNonEmpty,
    /** Max connections per API/Worker process (budget: max * (apiReplicas + workerReplicas)). */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

    REDIS_URL: optionalNonEmpty,

    JWT_ACCESS_SECRET: optionalNonEmpty,
    JWT_ACCESS_EXPIRES_IN: z
      .string()
      .regex(/^[1-9]\d{0,5}[smhd]$/)
      .default('15m'),
    JWT_REFRESH_EXPIRES_IN: z
      .string()
      .regex(/^[1-9]\d{0,5}[smhd]$/)
      .default('7d'),
    REFRESH_TOKEN_GRACE_WINDOW_MS: z.coerce.number().int().min(0).max(30_000).default(5_000),

    /** Comma-separated Google OAuth Client IDs (Android, Web, iOS) used to verify idToken audience. */
    GOOGLE_CLIENT_IDS: optionalNonEmpty,

    ENCRYPTION_SECRET: optionalNonEmpty,

    /** Rate limits */
    THROTTLE_TTL: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
    AUTH_GUEST_THROTTLE_TTL: z.coerce.number().int().positive().default(60_000),
    AUTH_GUEST_THROTTLE_LIMIT: z.coerce.number().int().positive().default(5),

    /** S3-compatible object storage */
    STORAGE_ENDPOINT: optionalNonEmpty,
    STORAGE_ACCESS_KEY_ID: optionalNonEmpty,
    STORAGE_SECRET_ACCESS_KEY: optionalNonEmpty,
    STORAGE_BUCKET: optionalNonEmpty,
    STORAGE_REGION: z.string().min(1).default('auto'),
    STORAGE_FORCE_PATH_STYLE: booleanFromEnv.default(false),
  })
  .superRefine((data, ctx) => {
    if (data.FEATURE_BULLMQ && !data.FEATURE_REDIS) {
      ctx.addIssue({
        code: 'custom',
        message: 'FEATURE_BULLMQ requires FEATURE_REDIS=true',
        path: ['FEATURE_BULLMQ'],
      });
    }

    if (data.FEATURE_AUTH && !data.FEATURE_PRISMA) {
      ctx.addIssue({
        code: 'custom',
        message: 'FEATURE_AUTH requires FEATURE_PRISMA=true',
        path: ['FEATURE_AUTH'],
      });
    }

    if (data.FEATURE_PRISMA && !data.DATABASE_URL) {
      ctx.addIssue({
        code: 'custom',
        message: 'DATABASE_URL is required when FEATURE_PRISMA=true',
        path: ['DATABASE_URL'],
      });
    }

    if (data.FEATURE_REDIS && !data.REDIS_URL) {
      ctx.addIssue({
        code: 'custom',
        message: 'REDIS_URL is required when FEATURE_REDIS=true',
        path: ['REDIS_URL'],
      });
    }

    if (data.FEATURE_GUEST && !data.FEATURE_AUTH) {
      ctx.addIssue({
        code: 'custom',
        message: 'FEATURE_GUEST requires FEATURE_AUTH=true',
        path: ['FEATURE_GUEST'],
      });
    }

    if (data.FEATURE_AUTH) {
      if (!data.JWT_ACCESS_SECRET || data.JWT_ACCESS_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          message: 'JWT_ACCESS_SECRET is required when FEATURE_AUTH=true (min 32 characters)',
          path: ['JWT_ACCESS_SECRET'],
        });
      }
      if (
        data.NODE_ENV === 'production' &&
        data.JWT_ACCESS_SECRET &&
        isPlaceholderSecret(data.JWT_ACCESS_SECRET)
      ) {
        ctx.addIssue({
          code: 'custom',
          message:
            'JWT_ACCESS_SECRET must not use a placeholder "change-me..." value in production',
          path: ['JWT_ACCESS_SECRET'],
        });
      }
    }

    if (data.FEATURE_STORAGE) {
      const storageKeys = [
        'STORAGE_ENDPOINT',
        'STORAGE_ACCESS_KEY_ID',
        'STORAGE_SECRET_ACCESS_KEY',
        'STORAGE_BUCKET',
      ] as const;
      for (const key of storageKeys) {
        if (!data[key]) {
          ctx.addIssue({
            code: 'custom',
            message: `${key} is required when FEATURE_STORAGE=true`,
            path: [key],
          });
        }
      }
    }

    if (data.APP_MODE === 'worker' && !data.FEATURE_BULLMQ) {
      ctx.addIssue({
        code: 'custom',
        message: 'APP_MODE=worker requires FEATURE_BULLMQ=true',
        path: ['APP_MODE'],
      });
    }
    if (data.NODE_ENV === 'production') {
      if (!data.ENCRYPTION_SECRET || data.ENCRYPTION_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          message: 'ENCRYPTION_SECRET is required in production (min 32 characters)',
          path: ['ENCRYPTION_SECRET'],
        });
      } else if (isPlaceholderSecret(data.ENCRYPTION_SECRET)) {
        ctx.addIssue({
          code: 'custom',
          message:
            'ENCRYPTION_SECRET must not use a placeholder "change-me..." value in production',
          path: ['ENCRYPTION_SECRET'],
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    REFRESH_TOKEN_GRACE_WINDOW_MS: data.FEATURE_REDIS ? data.REFRESH_TOKEN_GRACE_WINDOW_MS : 0,
    SWAGGER_ENABLED: data.SWAGGER_ENABLED ?? data.NODE_ENV !== 'production',
    TRUST_PROXY: data.TRUST_PROXY ?? 0,
    COOKIE_SAMESITE: data.COOKIE_SAMESITE ?? (data.NODE_ENV === 'production' ? 'strict' : 'lax'),
  }));

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const messages = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Environment validation failed:\n${messages.join('\n')}`);
  }
  return result.data;
}

export function getFeatureFlags(env: EnvConfig) {
  return {
    prisma: env.FEATURE_PRISMA,
    redis: env.FEATURE_REDIS,
    bullmq: env.FEATURE_BULLMQ,
    auth: env.FEATURE_AUTH,
    guest: env.FEATURE_GUEST,
    storage: env.FEATURE_STORAGE,
  };
}

export type FeatureFlags = ReturnType<typeof getFeatureFlags>;
