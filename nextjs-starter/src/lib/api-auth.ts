import { ErrorCodes } from '@/common/constants/error-codes';
import { ApiError } from '@/common/errors/api-error';

const AUTH_ENDPOINTS = new Set([
  '/auth/login',
  '/auth/guest',
  '/auth/google',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
]);

export function isAuthEndpoint(url: string | undefined): boolean {
  if (!url) {
    return false;
  }

  const path = url.split('?')[0];
  return AUTH_ENDPOINTS.has(path) || [...AUTH_ENDPOINTS].some((ep) => path.endsWith(ep));
}

export function shouldAttemptTokenRefresh(params: {
  status?: number;
  errorCode?: string;
  url?: string;
  alreadyRetried: boolean;
  featureAuth: boolean;
}): boolean {
  return (
    params.status === 401 &&
    params.errorCode !== ErrorCodes.INVALID_CREDENTIALS &&
    params.featureAuth &&
    !params.alreadyRetried &&
    !isAuthEndpoint(params.url)
  );
}

/**
 * Distinguishes definitive auth revocation/expiry from transient network or 5xx errors
 * so users are not logged out during brief connectivity blips or server restarts.
 */
export function isDefinitiveAuthFailure(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }
  if (error.code === ErrorCodes.REFRESH_RACE) {
    return false;
  }
  return error.status === 401 || error.status === 403 || error.code === ErrorCodes.UNAUTHORIZED;
}

/**
 * Unified REFRESH_RACE retry helper shared by Axios interceptor and auth store hydration.
 */
export async function refreshWithRaceRetry(
  refreshFn: () => Promise<void>,
  delayMs = 200,
): Promise<void> {
  try {
    await refreshFn();
  } catch (error) {
    if (error instanceof ApiError && error.code === ErrorCodes.REFRESH_RACE) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      await refreshFn();
      return;
    }
    throw error;
  }
}
