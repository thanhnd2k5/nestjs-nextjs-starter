import { validateEnv } from '@/config/env.schema';

describe('env.schema', () => {
  const baseEnv = {
    NODE_ENV: 'test',
    PORT: '3000',
    FEATURE_PRISMA: 'false',
    FEATURE_REDIS: 'false',
    FEATURE_BULLMQ: 'false',
    FEATURE_AUTH: 'false',
    FEATURE_STORAGE: 'false',
  };

  it('accepts minimal config with all features disabled', () => {
    const env = validateEnv(baseEnv);
    expect(env.FEATURE_PRISMA).toBe(false);
    expect(env.APP_NAME).toBe('nestjs-starter');
    expect(env.APP_MODE).toBe('all');
    expect(env.PORT).toBe(3000);
    expect(env.TRUST_PROXY).toBe(0);
    expect(env.COOKIE_SAMESITE).toBe('lax');
    expect(env.REFRESH_TOKEN_GRACE_WINDOW_MS).toBe(0);
  });

  it('rejects typos in boolean env vars instead of silently defaulting to false', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        FEATURE_PRISMA: 'ture',
      }),
    ).toThrow(/Invalid boolean value "ture"/);

    expect(() =>
      validateEnv({
        ...baseEnv,
        FEATURE_REDIS: 'yes',
      }),
    ).toThrow(/Invalid boolean value "yes"/);
  });

  it('defaults TRUST_PROXY=0 and COOKIE_SAMESITE=strict in production', () => {
    const env = validateEnv({
      ...baseEnv,
      NODE_ENV: 'production',
      ENCRYPTION_SECRET: 'production-encryption-secret-32-chars',
    });
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.TRUST_PROXY).toBe(0);
    expect(env.COOKIE_SAMESITE).toBe('strict');
  });

  it('allows overriding COOKIE_SAMESITE and TRUST_PROXY', () => {
    const env = validateEnv({
      ...baseEnv,
      NODE_ENV: 'production',
      ENCRYPTION_SECRET: 'production-encryption-secret-32-chars',
      TRUST_PROXY: '2',
      COOKIE_SAMESITE: 'none',
    });
    expect(env.TRUST_PROXY).toBe(2);
    expect(env.COOKIE_SAMESITE).toBe('none');
  });

  it('rejects FEATURE_BULLMQ without FEATURE_REDIS', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        FEATURE_BULLMQ: 'true',
        FEATURE_REDIS: 'false',
      }),
    ).toThrow(/FEATURE_BULLMQ requires FEATURE_REDIS/);
  });

  it('rejects FEATURE_AUTH without FEATURE_PRISMA', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        FEATURE_AUTH: 'true',
        FEATURE_PRISMA: 'false',
      }),
    ).toThrow(/FEATURE_AUTH requires FEATURE_PRISMA/);
  });

  it('requires DATABASE_URL when prisma enabled', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        FEATURE_PRISMA: 'true',
      }),
    ).toThrow(/DATABASE_URL is required/);
  });

  it('requires storage credentials when FEATURE_STORAGE=true', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        FEATURE_STORAGE: 'true',
      }),
    ).toThrow(/STORAGE_ENDPOINT is required when FEATURE_STORAGE=true/);
  });

  it('defaults SWAGGER_ENABLED to true in development', () => {
    const env = validateEnv(baseEnv);
    expect(env.SWAGGER_ENABLED).toBe(true);
  });

  it('requires ENCRYPTION_SECRET in production', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        NODE_ENV: 'production',
      }),
    ).toThrow(/ENCRYPTION_SECRET is required in production/);
  });

  it('requires JWT_ACCESS_SECRET min 32 chars when auth enabled and rejects placeholder in prod', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        FEATURE_PRISMA: 'true',
        FEATURE_AUTH: 'true',
        DATABASE_URL: 'postgresql://localhost:5432/test',
        JWT_ACCESS_SECRET: 'short',
      }),
    ).toThrow(/JWT_ACCESS_SECRET is required when FEATURE_AUTH=true \(min 32 characters\)/);

    expect(() =>
      validateEnv({
        ...baseEnv,
        NODE_ENV: 'production',
        FEATURE_PRISMA: 'true',
        FEATURE_AUTH: 'true',
        DATABASE_URL: 'postgresql://localhost:5432/test',
        JWT_ACCESS_SECRET: 'change-me-access-secret-min-32-chars',
        ENCRYPTION_SECRET: 'real-encryption-secret-32-chars-minimum',
      }),
    ).toThrow(/must not use a placeholder/);
  });

  it('requires bullmq for worker mode in production', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        NODE_ENV: 'production',
        APP_MODE: 'worker',
        ENCRYPTION_SECRET: 'real-encryption-secret-32-chars-minimum',
      }),
    ).toThrow(/APP_MODE=worker requires/);
  });
});
