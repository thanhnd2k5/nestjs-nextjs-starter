import { INestApplication } from '@nestjs/common';
import { getEnvConfig } from '@/config/env.loader';
import { createTestApp } from '../helpers/create-test-app';

interface ApiResponseBody {
  success?: boolean;
  data?: {
    accessToken?: string;
    refreshToken?: string;
    loggedOut?: boolean;
    isGuest?: boolean;
    email?: string | null;
    user?: {
      email?: string | null;
      isGuest?: boolean;
    };
  };
}

async function apiFetch(
  baseUrl: string,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    cookies?: string;
  } = {},
): Promise<{ status: number; body: ApiResponseBody; cookies: string }> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.cookies) {
    headers['Cookie'] = options.cookies;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  const body: ApiResponseBody = text ? (JSON.parse(text) as ApiResponseBody) : {};

  const setCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');

  return { status: res.status, body, cookies: cookieHeader };
}

describe('AuthController (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const env = getEnvConfig();
  const authEnabled = env.FEATURE_AUTH;

  beforeAll(async () => {
    if (!authEnabled) {
      return;
    }

    app = await createTestApp();
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  (authEnabled ? it : it.skip)(
    'auth flow: register → me → refresh (body, grace retry, cookie) → logout',
    async () => {
      const email = `user-${Date.now()}@example.com`;
      const password = 'password123';

      const registerRes = await apiFetch(baseUrl, '/auth/register', {
        method: 'POST',
        headers: { 'x-client-type': 'mobile' },
        body: { email, password, name: 'Test User' },
      });
      expect(registerRes.status).toBe(201);
      expect(registerRes.cookies).toBe('');
      expect(registerRes.body.success).toBe(true);
      expect(registerRes.body.data?.accessToken).toBeDefined();
      expect(registerRes.body.data?.refreshToken).toBeDefined();
      expect(registerRes.body.data?.user?.email).toBe(email);
      expect(registerRes.body.data?.user?.isGuest).toBe(false);

      const accessToken = registerRes.body.data!.accessToken!;
      const firstRefreshToken = registerRes.body.data!.refreshToken!;

      const meRes = await apiFetch(baseUrl, '/users/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      expect(meRes.status).toBe(200);
      expect(meRes.body.data?.email).toBe(email);

      // Mobile JSON body refresh
      const refreshMobileRes = await apiFetch(baseUrl, '/auth/refresh', {
        method: 'POST',
        headers: { 'x-client-type': 'mobile' },
        body: { refreshToken: firstRefreshToken },
      });
      expect(refreshMobileRes.status).toBe(201);
      expect(refreshMobileRes.body.data?.accessToken).toBeDefined();
      expect(refreshMobileRes.body.data?.refreshToken).toBeDefined();
      expect(refreshMobileRes.body.data?.refreshToken).not.toBe(firstRefreshToken);

      if (env.REFRESH_TOKEN_GRACE_WINDOW_MS > 0) {
        const retry = await apiFetch(baseUrl, '/auth/refresh', {
          method: 'POST',
          headers: { 'x-client-type': 'mobile' },
          body: { refreshToken: firstRefreshToken },
        });
        expect(retry.status).toBe(201);
        expect(retry.body.data?.refreshToken).toBe(refreshMobileRes.body.data?.refreshToken);
      }
      // Web client header omits refreshToken from JSON body (relies on httpOnly cookie)
      const refreshWebRes = await apiFetch(baseUrl, '/auth/refresh', {
        method: 'POST',
        headers: { 'x-client-type': 'web' },
        cookies: `refresh_token_v2=${refreshMobileRes.body.data?.refreshToken}`,
      });
      expect(refreshWebRes.status).toBe(201);
      expect(refreshWebRes.body.data?.accessToken).toBeDefined();
      expect(refreshWebRes.body.data?.refreshToken).toBeUndefined();

      const logoutRes = await apiFetch(baseUrl, '/auth/logout', {
        method: 'POST',
        cookies: refreshWebRes.cookies,
      });
      expect(logoutRes.status).toBe(201);
      expect(logoutRes.body.success).toBe(true);
      expect(logoutRes.body.data?.loggedOut).toBe(true);

      // Revoked session token can no longer refresh
      const afterLogoutRes = await apiFetch(baseUrl, '/auth/refresh', {
        method: 'POST',
        cookies: refreshWebRes.cookies,
      });
      expect(afterLogoutRes.status).toBe(401);
    },
  );

  (env.FEATURE_GUEST ? it : it.skip)(
    'guest flow: POST /auth/guest → GET /users/me (>5 calls allowed) & guest throttle enforced',
    async () => {
      const guestRes = await apiFetch(baseUrl, '/auth/guest', {
        method: 'POST',
        body: { deviceId: `device-${Date.now()}` },
      });
      expect(guestRes.status).toBe(201);
      expect(guestRes.body.data?.accessToken).toBeDefined();
      expect(guestRes.body.data?.refreshToken).toBeUndefined();
      expect(guestRes.body.data?.user?.isGuest).toBe(true);
      expect(guestRes.body.data?.user?.email).toBeNull();

      const token = guestRes.body.data!.accessToken!;
      // Verify /users/me is NOT throttled by the 5/min auth_guest limiter (call 7 times).
      for (let i = 0; i < 7; i++) {
        const meRes = await apiFetch(baseUrl, '/users/me', {
          headers: { Authorization: `Bearer ${token}` },
        });
        expect(meRes.status).toBe(200);
        expect(meRes.body.data?.isGuest).toBe(true);
      }

      // Verify POST /auth/guest IS limited at AUTH_GUEST_THROTTLE_LIMIT (default 5/min).
      // 1 call already made above -> next 4 succeed, 6th returns 429.
      for (let i = 0; i < env.AUTH_GUEST_THROTTLE_LIMIT - 1; i++) {
        const res = await apiFetch(baseUrl, '/auth/guest', {
          method: 'POST',
          body: { deviceId: `device-rate-${Date.now()}-${i}` },
        });
        expect(res.status).toBe(201);
      }
      const blockedRes = await apiFetch(baseUrl, '/auth/guest', {
        method: 'POST',
        body: { deviceId: `device-blocked-${Date.now()}` },
      });
      expect(blockedRes.status).toBe(429);
    },
  );
});
