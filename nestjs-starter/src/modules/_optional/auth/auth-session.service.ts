import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import Redis from 'ioredis';
import { AuthSession, Prisma } from '@/generated/prisma/client';
import { ENV_CONFIG, REDIS_CLIENT } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { EncryptedPayload, EncryptionService } from '@/infrastructure/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthRequestMeta, AuthTokenPair } from './auth.types';
import { createFamilyId, generateOpaqueToken, hashToken } from './auth.utils';

export type CreateSessionParams = {
  userId: string;
  expiresAt: Date;
  familyId?: string;
  meta?: AuthRequestMeta;
  tx?: Prisma.TransactionClient;
};

export type RotateResult =
  | {
      status: 'rotated';
      session: AuthSession;
      refreshToken: string;
      previousSession: AuthSession;
      oldTokenHash: string;
    }
  | { status: 'grace'; existingSession: AuthSession; oldTokenHash: string }
  | { status: 'reuse'; familyId: string }
  | { status: 'revoked' }
  | { status: 'expired' }
  | { status: 'invalid' };

export function refreshGraceCacheKey(oldTokenHash: string): string {
  return `auth:rt_grace:${oldTokenHash}`;
}

@Injectable()
export class AuthSessionService {
  private readonly logger = new Logger(AuthSessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  async createSession(
    params: CreateSessionParams,
  ): Promise<{ session: AuthSession; refreshToken: string }> {
    const db = params.tx ?? this.prisma;
    const refreshToken = generateOpaqueToken();
    const session = await db.authSession.create({
      data: {
        userId: params.userId,
        familyId: params.familyId ?? createFamilyId(),
        tokenHash: hashToken(refreshToken),
        deviceId: params.meta?.deviceId?.trim() || null,
        userAgent: params.meta?.userAgent?.trim() || null,
        ip: params.meta?.ip?.trim() || null,
        expiresAt: params.expiresAt,
      },
    });

    return { session, refreshToken };
  }

  // Use the same per-user row lock for rotation, logout and logout-all. Otherwise a
  // concurrent UPDATE may miss a successor inserted after its statement snapshot.
  private async lockSessionOwner(tx: Prisma.TransactionClient, tokenHash: string) {
    const [owner] = await tx.$queryRaw<Array<{ family_id: string }>>`
      SELECT s.family_id FROM "User" u
      JOIN auth_sessions s ON s.user_id = u.id
      WHERE s.token_hash = ${tokenHash}
      FOR UPDATE OF u
    `;
    return owner;
  }

  /**
   * Atomically claim and rotate a refresh token inside a Prisma transaction.
   * - Reuse of an already-rotated token OUTSIDE the grace window revokes the entire `familyId`.
   * - Retry INSIDE the grace window (default 5s) preserves the session family to survive flaky mobile networks.
   */
  async rotateRefreshToken(
    refreshToken: string,
    options: { expiresAt?: Date; meta?: AuthRequestMeta } = {},
  ): Promise<RotateResult> {
    const oldTokenHash = hashToken(refreshToken);
    const graceWindowMs = this.env.REFRESH_TOKEN_GRACE_WINDOW_MS;

    return this.prisma.$transaction(async (tx) => {
      const owner = await this.lockSessionOwner(tx, oldTokenHash);
      if (!owner) return { status: 'invalid' as const };
      const now = new Date();
      const claimedCount = await tx.authSession.updateMany({
        where: {
          tokenHash: oldTokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });

      if (claimedCount.count === 0) {
        const existing = await tx.authSession.findUnique({
          where: { tokenHash: oldTokenHash },
          include: { replacement: true },
        });

        if (!existing) {
          return { status: 'invalid' as const };
        }

        if (existing.replacedBy) {
          const elapsedMs = existing.revokedAt ? Date.now() - existing.revokedAt.getTime() : -1;
          const withinGrace = graceWindowMs > 0 && elapsedMs >= 0 && elapsedMs <= graceWindowMs;
          const replacementStillActive =
            existing.replacement !== null &&
            existing.replacement.revokedAt === null &&
            existing.replacement.expiresAt > now;

          if (withinGrace && replacementStillActive) {
            return {
              status: 'grace' as const,
              existingSession: existing,
              oldTokenHash,
            };
          }

          await this.revokeFamily(existing.familyId, now, tx);
          return { status: 'reuse' as const, familyId: existing.familyId };
        }

        if (existing.revokedAt) {
          return { status: 'revoked' as const };
        }

        if (existing.expiresAt <= now) {
          return { status: 'expired' as const };
        }

        return { status: 'invalid' as const };
      }

      const claimed = await tx.authSession.findUniqueOrThrow({
        where: { tokenHash: oldTokenHash },
      });

      const { session: newSession, refreshToken: newRefreshToken } = await this.createSession({
        userId: claimed.userId,
        familyId: claimed.familyId,
        expiresAt: options.expiresAt ?? claimed.expiresAt,
        meta: {
          deviceId: options.meta?.deviceId ?? claimed.deviceId,
          userAgent: options.meta?.userAgent ?? claimed.userAgent,
          ip: options.meta?.ip ?? claimed.ip,
        },
        tx,
      });

      const previousSession = await tx.authSession.update({
        where: { id: claimed.id },
        data: { replacedBy: newSession.id },
      });

      return {
        status: 'rotated' as const,
        session: newSession,
        refreshToken: newRefreshToken,
        previousSession,
        oldTokenHash,
      };
    });
  }

  async cacheGraceRotationResult(oldTokenHash: string, pair: AuthTokenPair): Promise<void> {
    if (!this.redis || this.env.REFRESH_TOKEN_GRACE_WINDOW_MS <= 0) {
      return;
    }

    try {
      const encrypted = this.encryption.encrypt(JSON.stringify(pair));
      await this.redis.set(
        refreshGraceCacheKey(oldTokenHash),
        JSON.stringify(encrypted),
        'PX',
        this.env.REFRESH_TOKEN_GRACE_WINDOW_MS,
      );
    } catch (error) {
      this.logger.warn(`Failed to store refresh grace cache: ${(error as Error).message}`);
    }
  }

  async getGraceRotationResult(oldTokenHash: string): Promise<AuthTokenPair | null> {
    if (!this.redis) {
      return null;
    }

    try {
      const raw = await this.redis.get(refreshGraceCacheKey(oldTokenHash));
      if (!raw) {
        return null;
      }
      const payload = JSON.parse(raw) as EncryptedPayload;
      return JSON.parse(this.encryption.decrypt(payload)) as AuthTokenPair;
    } catch (error) {
      this.logger.warn(`Failed to read refresh grace cache: ${(error as Error).message}`);
      return null;
    }
  }

  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    const tokenHash = hashToken(refreshToken);
    await this.prisma.$transaction(async (tx) => {
      const owner = await this.lockSessionOwner(tx, tokenHash);
      if (owner) await this.revokeFamily(owner.family_id, new Date(), tx);
    });
  }

  async revokeFamily(
    familyId: string,
    revokedAt = new Date(),
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.authSession.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt },
    });
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      await tx.authSession.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
        },
        data: { revokedAt: new Date() },
      });
    });
  }
}
