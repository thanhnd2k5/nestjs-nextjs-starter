import { Inject, Injectable } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import {
  ServiceUnavailableAppException,
  UnauthorizedAppException,
} from '@/common/exceptions/app.exception';

export interface VerifiedGoogleIdentity {
  providerUserId: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  avatarUrl?: string;
}

@Injectable()
export class GoogleOAuthService {
  private readonly client = new OAuth2Client();
  private readonly clientIds: string[];

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    this.clientIds = (env.GOOGLE_CLIENT_IDS ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0);
  }

  isConfigured(): boolean {
    return this.clientIds.length > 0;
  }

  async verifyIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableAppException(
        'Google OAuth is not configured (set GOOGLE_CLIENT_IDS)',
        'OAUTH_NOT_CONFIGURED',
      );
    }

    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.clientIds,
      });
      const payload = ticket.getPayload();

      if (!payload?.sub || !payload.email) {
        throw new UnauthorizedAppException(
          'Google ID token missing required identity claims',
          'OAUTH_INVALID_TOKEN',
        );
      }

      if (!payload.email_verified) {
        throw new UnauthorizedAppException(
          'Google account email is not verified',
          'OAUTH_INVALID_TOKEN',
        );
      }

      return {
        providerUserId: payload.sub,
        email: payload.email.trim().toLowerCase(),
        emailVerified: true,
        name: payload.name,
        avatarUrl: payload.picture,
      };
    } catch (error) {
      if (error instanceof UnauthorizedAppException) {
        throw error;
      }
      throw new UnauthorizedAppException('Invalid Google ID token', 'OAUTH_INVALID_TOKEN');
    }
  }
}
