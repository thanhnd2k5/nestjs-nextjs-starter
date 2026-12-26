import { validateEnv } from '@/config/env.schema';
import { EncryptionService } from '@/infrastructure/crypto/encryption.service';
import { AuthSessionService } from '@/modules/_optional/auth/auth-session.service';
import { hashToken } from '@/modules/_optional/auth/auth.utils';
import { PrismaService } from '@/modules/_optional/prisma/prisma.service';

describe('AuthSessionService', () => {
  const env = validateEnv({
    NODE_ENV: 'test',
    FEATURE_REDIS: true,
    REDIS_URL: 'redis://localhost:6379',
    REFRESH_TOKEN_GRACE_WINDOW_MS: '5000',
  });
  const encryption = new EncryptionService(env);

  it('rotates an active refresh token atomically inside transaction', async () => {
    const oldToken = 'raw-old-token-value-123456';
    const oldHash = hashToken(oldToken);
    const future = new Date(Date.now() + 60_000);

    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ family_id: 'fam-1' }]),
      authSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'sess-1',
          userId: 'user-1',
          familyId: 'fam-1',
          tokenHash: oldHash,
          deviceId: 'dev-1',
          userAgent: 'flutter',
          ip: '127.0.0.1',
          expiresAt: future,
          revokedAt: new Date(),
          replacedBy: null,
        }),
        create: jest.fn().mockResolvedValue({
          id: 'sess-2',
          userId: 'user-1',
          familyId: 'fam-1',
          tokenHash: 'new-hash',
          expiresAt: future,
          revokedAt: null,
          replacedBy: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'sess-1',
          replacedBy: 'sess-2',
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };

    const service = new AuthSessionService(prisma as unknown as PrismaService, encryption, env);
    const result = await service.rotateRefreshToken(oldToken);

    expect(result.status).toBe('rotated');
    if (result.status === 'rotated') {
      expect(result.session.familyId).toBe('fam-1');
      expect(result.refreshToken).not.toBe(oldToken);
      expect(result.oldTokenHash).toBe(oldHash);
    }
    expect(tx.authSession.update).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
      data: { replacedBy: 'sess-2' },
    });
  });

  it('returns grace status without revoking family when retried within 5s window', async () => {
    const token = 'retried-token-within-grace';
    const recentRevokedAt = new Date(Date.now() - 2_000);
    const future = new Date(Date.now() + 60_000);

    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ family_id: 'fam-1' }]),
      authSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'sess-1',
          userId: 'user-1',
          familyId: 'fam-1',
          revokedAt: recentRevokedAt,
          expiresAt: future,
          replacedBy: 'sess-2',
          replacement: {
            id: 'sess-2',
            revokedAt: null,
            expiresAt: future,
          },
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };

    const service = new AuthSessionService(prisma as unknown as PrismaService, encryption, env);
    const result = await service.rotateRefreshToken(token);

    expect(result.status).toBe('grace');
    expect(tx.authSession.updateMany).toHaveBeenCalledTimes(1); // Only the initial claim attempt
  });

  it('revokes entire session family on token reuse outside grace window', async () => {
    const token = 'reused-stolen-token';
    const oldRevokedAt = new Date(Date.now() - 10_000);
    const future = new Date(Date.now() + 60_000);

    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ family_id: 'fam-1' }]),
      authSession: {
        updateMany: jest
          .fn()
          .mockResolvedValueOnce({ count: 0 })
          .mockResolvedValueOnce({ count: 2 }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'sess-1',
          userId: 'user-1',
          familyId: 'fam-compromised',
          revokedAt: oldRevokedAt,
          expiresAt: future,
          replacedBy: 'sess-2',
          replacement: {
            id: 'sess-2',
            revokedAt: null,
            expiresAt: future,
          },
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };

    const service = new AuthSessionService(prisma as unknown as PrismaService, encryption, env);
    const result = await service.rotateRefreshToken(token);

    expect(result).toEqual({ status: 'reuse', familyId: 'fam-compromised' });
    expect(tx.authSession.updateMany).toHaveBeenNthCalledWith(2, {
      where: { familyId: 'fam-compromised', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('encrypts and restores grace-window token pairs via Redis', async () => {
    const store = new Map<string, string>();
    const mockRedis = {
      set: jest.fn(async (k: string, v: string) => {
        store.set(k, v);
        return 'OK';
      }),
      get: jest.fn(async (k: string) => store.get(k) ?? null),
    };
    const service = new AuthSessionService(
      {} as PrismaService,
      encryption,
      env,
      mockRedis as never,
    );

    const pair = {
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
      user: {
        id: 'u1',
        name: 'User',
        email: null,
        avatarUrl: null,
        role: 'user' as const,
        isGuest: true,
      },
    };

    await service.cacheGraceRotationResult('hash-123', pair);
    expect(store.get('auth:rt_grace:hash-123')).not.toContain('ref-1'); // stored encrypted
    const restored = await service.getGraceRotationResult('hash-123');
    expect(restored).toEqual(pair);
  });
});
