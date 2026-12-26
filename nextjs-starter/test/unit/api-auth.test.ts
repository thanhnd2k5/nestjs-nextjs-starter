import { describe, expect, it, vi } from 'vitest';
import { ErrorCodes } from '@/common/constants/error-codes';
import { ApiError } from '@/common/errors/api-error';
import {
  isAuthEndpoint,
  isDefinitiveAuthFailure,
  refreshWithRaceRetry,
  shouldAttemptTokenRefresh,
} from '@/lib/api-auth';
import { rewriteSetCookiePath } from '@/lib/proxy-handler';
import { isProxyPathAllowed } from '@/common/constants/proxy';

describe('api-auth', () => {
  it('detects auth endpoints', () => {
    expect(isAuthEndpoint('/auth/login')).toBe(true);
    expect(isAuthEndpoint('/auth/refresh')).toBe(true);
    expect(isAuthEndpoint('/users/me')).toBe(false);
    expect(isAuthEndpoint('/api/auth/refresh')).toBe(true);
  });

  it('skips refresh retry for auth endpoints', () => {
    expect(
      shouldAttemptTokenRefresh({
        status: 401,
        errorCode: ErrorCodes.UNAUTHORIZED,
        url: '/auth/refresh',
        alreadyRetried: false,
        featureAuth: true,
      }),
    ).toBe(false);
  });

  it('allows refresh retry for protected API calls', () => {
    expect(
      shouldAttemptTokenRefresh({
        status: 401,
        errorCode: ErrorCodes.UNAUTHORIZED,
        url: '/users/me',
        alreadyRetried: false,
        featureAuth: true,
      }),
    ).toBe(true);
  });

  it('does not retry invalid credentials', () => {
    expect(
      shouldAttemptTokenRefresh({
        status: 401,
        errorCode: ErrorCodes.INVALID_CREDENTIALS,
        url: '/users/me',
        alreadyRetried: false,
        featureAuth: true,
      }),
    ).toBe(false);
  });
});

describe('proxy', () => {
  it('allows known path prefixes', () => {
    expect(isProxyPathAllowed('auth/login')).toBe(true);
    expect(isProxyPathAllowed('users/me')).toBe(true);
    expect(isProxyPathAllowed('health')).toBe(true);
    expect(isProxyPathAllowed('health/ready')).toBe(true);
    expect(isProxyPathAllowed('healthcheck-other')).toBe(false);
    expect(isProxyPathAllowed('')).toBe(true);
    expect(isProxyPathAllowed('admin/secret')).toBe(false);
  });

  it('rewrites Set-Cookie path for proxy mode', () => {
    expect(rewriteSetCookiePath('session=test; Path=/v2/auth; HttpOnly')).toContain(
      'Path=/api/auth;',
    );
    const cookie = 'refresh_token_v2=abc; Path=/auth; HttpOnly; SameSite=Lax';
    expect(rewriteSetCookiePath(cookie)).toContain('Path=/api/auth;');
  });
});

describe('refresh race and definitive auth failure', () => {
  it('only treats 401/403/UNAUTHORIZED (not REFRESH_RACE or network/5xx) as definitive', () => {
    expect(
      isDefinitiveAuthFailure(
        new ApiError({ code: ErrorCodes.UNAUTHORIZED, message: 'expired' }, 401),
      ),
    ).toBe(true);
    expect(
      isDefinitiveAuthFailure(
        new ApiError({ code: ErrorCodes.FORBIDDEN, message: 'forbidden' }, 403),
      ),
    ).toBe(true);
    expect(
      isDefinitiveAuthFailure(
        new ApiError({ code: ErrorCodes.REFRESH_RACE, message: 'race' }, 401),
      ),
    ).toBe(false);
    expect(
      isDefinitiveAuthFailure(
        new ApiError({ code: ErrorCodes.INTERNAL_ERROR, message: '503' }, 503),
      ),
    ).toBe(false);
    expect(isDefinitiveAuthFailure(new Error('Network down'))).toBe(false);
  });

  it('retries once on REFRESH_RACE and succeeds', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ code: ErrorCodes.REFRESH_RACE, message: 'race' }, 401))
      .mockResolvedValueOnce(undefined);

    await expect(refreshWithRaceRetry(fn, 1)).resolves.toBeUndefined();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('does not retry on definitive unauthorized error', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({ code: ErrorCodes.UNAUTHORIZED, message: 'revoked' }, 401),
      );

    await expect(refreshWithRaceRetry(fn, 1)).rejects.toBeInstanceOf(ApiError);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
