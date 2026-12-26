import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ENV_CONFIG } from '@/config/config.constants';
import { validateEnv } from '@/config/env.schema';
import { configureApp } from '@/bootstrap/configure-app';
import { AppModule } from '@/app.module';

describe('API_PREFIX=api compatibility (e2e)', () => {
  const authEnabled = process.env.FEATURE_AUTH === 'true';
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    if (!authEnabled) {
      return;
    }

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ENV_CONFIG)
      .useValue(
        validateEnv({
          ...process.env,
          API_PREFIX: 'api',
        }),
      )
      .compile();

    app = moduleFixture.createNestApplication({ bufferLogs: true });
    app.enableShutdownHooks();
    const env = app.get(ENV_CONFIG);
    configureApp(app, env);
    await app.init();
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    if (app) {
      const server = app.getHttpServer() as { closeAllConnections?: () => void };
      server.closeAllConnections?.();
      await app.close();
    }
  });

  (authEnabled ? it : it.skip)(
    'keeps /health, /health/live, /health/ready at root and unwrapped when API_PREFIX=api',
    async () => {
      for (const path of ['/health', '/health/live', '/health/ready']) {
        const res = await fetch(`${baseUrl}${path}`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as { status?: string; data?: unknown };
        expect(body.status).toBe('ok');
        expect(body.data).toBeUndefined();
      }
    },
  );

  (authEnabled ? it : it.skip)(
    'sets refresh cookie Path=/api/auth and omits refreshToken from JSON when refreshing via cookie',
    async () => {
      const registerRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: `prefix-${Date.now()}@example.com`,
          password: 'password123',
        }),
      });
      expect(registerRes.status).toBe(201);
      expect(await registerRes.json()).not.toHaveProperty('data.refreshToken');
      const setCookies = registerRes.headers.getSetCookie();
      expect(setCookies.some((c) => c.includes('Path=/api/auth'))).toBe(true);

      const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
      // Even if a caller sends `x-client-type: mobile`, cookie-based refresh MUST omit refreshToken from JSON.
      const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'x-client-type': 'mobile' },
      });
      expect(refreshRes.status).toBe(201);
      const body = (await refreshRes.json()) as {
        data?: { accessToken?: string; refreshToken?: string };
      };
      expect(body.data?.accessToken).toBeDefined();
      expect(body.data?.refreshToken).toBeUndefined();
    },
  );
});
