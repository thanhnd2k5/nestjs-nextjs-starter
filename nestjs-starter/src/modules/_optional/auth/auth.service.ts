import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { User } from '@/generated/prisma/client';
import {
  ConflictAppException,
  InvalidCredentialsException,
  UnauthorizedAppException,
} from '@/common/exceptions/app.exception';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { PrismaService } from '../prisma/prisma.service';
import { AuthSessionService } from './auth-session.service';
import {
  AuthJwtPayload,
  AuthProfile,
  AuthRequestMeta,
  AuthTokenPair,
  AuthUserSummary,
  JwtExpiresIn,
} from './auth.types';
import { durationToMs, isPrismaUniqueConstraintError, normalizeEmail } from './auth.utils';
import { GuestAuthDto, LoginDto, RegisterDto } from './dto/auth.dto';
import { GoogleOAuthService } from './google-oauth.service';

const DEFAULT_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 12;
const GRACE_CACHE_POLL_DELAYS_MS = [50, 100, 150];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly sessionService: AuthSessionService,
    private readonly googleOAuth: GoogleOAuthService,
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
  ) {}

  async register(dto: RegisterDto, meta: AuthRequestMeta = {}): Promise<AuthTokenPair> {
    const email = normalizeEmail(dto.email);
    const existing = await this.prisma.user.findFirst({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictAppException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          name: dto.name?.trim() || email.split('@')[0] || 'User',
          isGuest: false,
          lastActiveAt: new Date(),
        },
      });
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ConflictAppException('Email already registered');
      }
      throw error;
    }

    return this.issueSessionTokens(user, { ...meta, deviceId: dto.deviceId ?? meta.deviceId });
  }

  async login(dto: LoginDto, meta: AuthRequestMeta = {}): Promise<AuthTokenPair> {
    const email = normalizeEmail(dto.email);
    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });

    if (!user || !user.passwordHash) {
      throw new InvalidCredentialsException();
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new InvalidCredentialsException();
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    });

    return this.issueSessionTokens(updated, { ...meta, deviceId: dto.deviceId ?? meta.deviceId });
  }

  async createGuest(dto: GuestAuthDto, meta: AuthRequestMeta = {}): Promise<AuthTokenPair> {
    const user = await this.prisma.user.create({
      data: {
        name: dto.name?.trim() || 'User',
        email: null,
        passwordHash: null,
        isGuest: true,
        lastActiveAt: new Date(),
      },
    });

    return this.issueSessionTokens(user, { ...meta, deviceId: dto.deviceId ?? meta.deviceId });
  }

  async signInWithGoogle(idToken: string, meta: AuthRequestMeta = {}): Promise<AuthTokenPair> {
    const identity = await this.googleOAuth.verifyIdToken(idToken);
    let user: User;

    try {
      user = await this.resolveOrCreateGoogleUser(identity);
    } catch (error) {
      // Handle concurrent double-tap sign-in on first Google login cleanly.
      if (isPrismaUniqueConstraintError(error)) {
        user = await this.resolveOrCreateGoogleUser(identity);
      } else {
        throw error;
      }
    }

    return this.issueSessionTokens(user, meta);
  }

  private async resolveOrCreateGoogleUser(identity: {
    providerUserId: string;
    email: string;
    name?: string;
    avatarUrl?: string;
  }): Promise<User> {
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const existingOAuth = await tx.userOAuthAccount.findUnique({
        where: {
          provider_providerUserId: {
            provider: 'google',
            providerUserId: identity.providerUserId,
          },
        },
        include: { user: true },
      });

      if (existingOAuth) {
        if (existingOAuth.user.deletedAt) {
          throw new UnauthorizedAppException(
            'This account has been deleted. Please contact support to restore it.',
          );
        }

        return tx.user.update({
          where: { id: existingOAuth.user.id },
          data: {
            lastActiveAt: now,
            avatarUrl: existingOAuth.user.avatarUrl ?? identity.avatarUrl ?? null,
          },
        });
      }

      const existingByEmail = await tx.user.findFirst({
        where: { email: identity.email },
        select: { id: true },
      });

      if (existingByEmail) {
        // Strict identity matching: never auto-link an unknown Google `sub` onto an existing user by email.
        // User must sign in to the existing account first and call POST /auth/link-google explicitly.
        throw new ConflictAppException(
          'An account with this email already exists. Please sign in first and link Google in settings.',
          'CONFLICT',
        );
      }

      return tx.user.create({
        data: {
          email: identity.email,
          passwordHash: null,
          name: identity.name?.trim() || identity.email.split('@')[0] || 'User',
          avatarUrl: identity.avatarUrl ?? null,
          isGuest: false,
          lastActiveAt: now,
          oauthAccounts: {
            create: {
              provider: 'google',
              providerUserId: identity.providerUserId,
              email: identity.email,
            },
          },
        },
      });
    });
  }

  /**
   * Link a Google identity without changing the authenticated user ID.
   */
  async linkGoogleAccount(
    userId: string,
    idToken: string,
    meta: AuthRequestMeta = {},
  ): Promise<AuthTokenPair> {
    const identity = await this.googleOAuth.verifyIdToken(idToken);
    const now = new Date();
    let user: User;

    try {
      user = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
        const currentUser = await tx.user.findFirst({
          where: { id: userId, deletedAt: null },
        });
        if (!currentUser) {
          throw new UnauthorizedAppException('User not found');
        }

        const existingOAuth = await tx.userOAuthAccount.findUnique({
          where: {
            provider_providerUserId: {
              provider: 'google',
              providerUserId: identity.providerUserId,
            },
          },
        });

        if (existingOAuth) {
          if (existingOAuth.userId === currentUser.id) {
            return tx.user.update({
              where: { id: currentUser.id },
              data: { isGuest: false, lastActiveAt: now },
            });
          }

          throw new ConflictAppException(
            'This Google account is already linked to another account',
            'OAUTH_ACCOUNT_ALREADY_LINKED',
          );
        }

        const existingEmailOwner = await tx.user.findFirst({
          where: {
            email: identity.email,
            deletedAt: null,
            id: { not: currentUser.id },
          },
          select: { id: true },
        });

        if (existingEmailOwner) {
          throw new ConflictAppException(
            'Email is already registered to another account',
            'CONFLICT',
          );
        }

        await tx.userOAuthAccount.create({
          data: {
            userId: currentUser.id,
            provider: 'google',
            providerUserId: identity.providerUserId,
            email: identity.email,
          },
        });

        // Revoke previous anonymous guest sessions when upgrading to a linked Google account.
        if (currentUser.isGuest) {
          await tx.authSession.updateMany({
            where: { userId: currentUser.id, revokedAt: null },
            data: { revokedAt: now },
          });
        }

        return tx.user.update({
          where: { id: currentUser.id },
          data: {
            isGuest: false,
            email: currentUser.email ?? identity.email,
            name:
              currentUser.name === 'User' && identity.name
                ? identity.name.trim()
                : currentUser.name,
            avatarUrl: currentUser.avatarUrl ?? identity.avatarUrl ?? null,
            lastActiveAt: now,
          },
        });
      });
    } catch (error) {
      if (isPrismaUniqueConstraintError(error)) {
        throw new ConflictAppException(
          'This Google account or email is already linked to another account',
          'OAUTH_ACCOUNT_ALREADY_LINKED',
        );
      }
      throw error;
    }

    return this.issueSessionTokens(user, meta);
  }

  async refresh(refreshToken: string, meta: AuthRequestMeta = {}): Promise<AuthTokenPair> {
    const expiresAt = this.computeRefreshExpiresAt();
    const result = await this.sessionService.rotateRefreshToken(refreshToken, { expiresAt, meta });

    if (result.status === 'reuse') {
      throw new UnauthorizedAppException(
        'Refresh token reuse detected. Please sign in again.',
        'TOKEN_REUSE_DETECTED',
      );
    }

    if (result.status === 'grace') {
      // Poll briefly in case the winning concurrent request is still writing the encrypted cache.
      let cached = await this.sessionService.getGraceRotationResult(result.oldTokenHash);
      for (const delayMs of GRACE_CACHE_POLL_DELAYS_MS) {
        if (cached) {
          break;
        }
        await sleep(delayMs);
        cached = await this.sessionService.getGraceRotationResult(result.oldTokenHash);
      }
      if (cached) {
        return cached;
      }
      throw new UnauthorizedAppException(
        'Refresh already completed. Please retry.',
        'REFRESH_RACE',
      );
    }

    if (result.status !== 'rotated') {
      throw new UnauthorizedAppException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findFirst({
      where: { id: result.session.userId, deletedAt: null },
    });

    if (!user) {
      await this.sessionService.revokeFamily(result.session.familyId);
      throw new UnauthorizedAppException('User no longer active');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    });

    const pair: AuthTokenPair = {
      accessToken: this.signAccessToken({
        sub: user.id,
        email: user.email,
        role: user.role,
        isGuest: user.isGuest,
        sid: result.session.id,
      }),
      refreshToken: result.refreshToken,
      user: this.toUserSummary(user),
    };

    await this.sessionService.cacheGraceRotationResult(result.oldTokenHash, pair);
    return pair;
  }

  async logout(refreshToken?: string): Promise<void> {
    if (refreshToken) {
      await this.sessionService.revokeByRefreshToken(refreshToken);
    }
  }

  async logoutAll(userId: string): Promise<void> {
    await this.sessionService.revokeAllForUser(userId);
  }

  async getProfile(userId: string): Promise<AuthProfile | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) {
      return null;
    }

    return {
      ...this.toUserSummary(user),
      createdAt: user.createdAt,
    };
  }

  signAccessToken(payload: AuthJwtPayload): string {
    return this.jwtService.sign(
      {
        sub: payload.sub,
        email: payload.email,
        role: payload.role,
        isGuest: payload.isGuest,
        ...(payload.sid ? { sid: payload.sid } : {}),
      },
      {
        expiresIn: this.env.JWT_ACCESS_EXPIRES_IN as JwtExpiresIn,
      },
    );
  }

  getRefreshMaxAgeMs(): number {
    return durationToMs(this.env.JWT_REFRESH_EXPIRES_IN, DEFAULT_REFRESH_TTL_MS);
  }

  private computeRefreshExpiresAt(): Date {
    return new Date(Date.now() + this.getRefreshMaxAgeMs());
  }

  private async issueSessionTokens(user: User, meta: AuthRequestMeta): Promise<AuthTokenPair> {
    const { session, refreshToken } = await this.sessionService.createSession({
      userId: user.id,
      expiresAt: this.computeRefreshExpiresAt(),
      meta,
    });

    return {
      accessToken: this.signAccessToken({
        sub: user.id,
        email: user.email,
        role: user.role,
        isGuest: user.isGuest,
        sid: session.id,
      }),
      refreshToken,
      user: this.toUserSummary(user),
    };
  }

  private toUserSummary(user: User): AuthUserSummary {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      role: user.role,
      isGuest: user.isGuest,
    };
  }
}
