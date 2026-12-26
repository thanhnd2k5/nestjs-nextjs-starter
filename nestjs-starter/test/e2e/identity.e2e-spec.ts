import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { getEnvConfig } from '@/config/env.loader';
import { AuthService } from '@/modules/_optional/auth/auth.service';
import { GoogleOAuthService } from '@/modules/_optional/auth/google-oauth.service';
import { PrismaService } from '@/modules/_optional/prisma/prisma.service';
import { createTestApp } from '../helpers/create-test-app';

const env = getEnvConfig();
(env.FEATURE_AUTH ? describe : describe.skip)('Identity boundaries', () => {
  let app: INestApplication;
  let auth: AuthService;
  let db: PrismaService;
  const email = randomUUID() + '@example.com';

  beforeAll(async () => {
    app = await createTestApp();
    auth = app.get(AuthService);
    db = app.get(PrismaService);
    jest.spyOn(app.get(GoogleOAuthService), 'verifyIdToken').mockImplementation(async (sub) => ({
      providerUserId: sub,
      email,
      emailVerified: true,
    }));
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await app?.close();
  });

  it('never merges a new Google subject into an existing account by email', async () => {
    const sub = randomUUID();
    const first = await auth.signInWithGoogle(sub);
    const next = await auth.signInWithGoogle(sub);
    expect(next.user.id).toBe(first.user.id);
    await expect(auth.signInWithGoogle(randomUUID())).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('protects /users/me without an access token', async () => {
    const response = await fetch((await app.getUrl()) + '/users/me');
    expect(response.status).toBe(401);
    await response.text();
  });

  it('logs out a session even when a concurrent refresh has just changed the cookie', async () => {
    const first = await auth.register({
      email: randomUUID() + '@example.com',
      password: 'password123',
    });
    const other = await auth.login({ email: first.user.email!, password: 'password123' });
    const successor = await auth.refresh(first.refreshToken);
    await auth.logout(first.refreshToken);
    await expect(auth.refresh(successor.refreshToken)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    await expect(auth.refresh(other.refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('leaves no active refresh token after concurrent logout-all and rotation', async () => {
    const first = await auth.register({
      email: randomUUID() + '@example.com',
      password: 'password123',
    });
    const [, logout] = await Promise.allSettled([
      auth.refresh(first.refreshToken),
      auth.logoutAll(first.user.id),
    ]);
    expect(logout.status).toBe('fulfilled');
    expect(await db.authSession.count({ where: { userId: first.user.id, revokedAt: null } })).toBe(
      0,
    );
  });

  it('revokes the live successor on reuse after the grace period', async () => {
    const initial = await auth.register({
      email: randomUUID() + '@example.com',
      password: 'password123',
    });
    const next = await auth.refresh(initial.refreshToken);
    await db.authSession.updateMany({
      where: { userId: initial.user.id, replacedBy: { not: null } },
      data: { revokedAt: new Date(Date.now() - 60000) },
    });
    await expect(auth.refresh(initial.refreshToken)).rejects.toMatchObject({
      code: 'TOKEN_REUSE_DETECTED',
    });
    await expect(auth.refresh(next.refreshToken)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  (env.REFRESH_TOKEN_GRACE_WINDOW_MS > 0 ? it : it.skip)(
    'coalesces two concurrent refreshes',
    async () => {
      const pair = await auth.register({
        email: randomUUID() + '@example.com',
        password: 'password123',
      });
      const [a, b] = await Promise.all([
        auth.refresh(pair.refreshToken),
        auth.refresh(pair.refreshToken),
      ]);
      expect(a.refreshToken === b.refreshToken).toBe(true);
      expect(await db.authSession.count({ where: { userId: pair.user.id, revokedAt: null } })).toBe(
        1,
      );
    },
  );
});
