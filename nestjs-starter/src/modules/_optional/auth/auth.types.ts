import { AuthenticatedUserRole } from '@/common/types/authenticated-user';

export interface AuthJwtPayload {
  sub: string;
  email: string | null;
  role: AuthenticatedUserRole;
  isGuest: boolean;
  sid?: string;
}

export type JwtExpiresIn = `${number}${'s' | 'm' | 'h' | 'd'}`;

export interface AuthUserSummary {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  role: AuthenticatedUserRole;
  isGuest: boolean;
}

export interface AuthTokenPair {
  accessToken: string;
  refreshToken: string;
  user: AuthUserSummary;
}

export interface AuthProfile extends AuthUserSummary {
  createdAt: Date;
}

export interface AuthRequestMeta {
  deviceId?: string | null;
  userAgent?: string | null;
  ip?: string | null;
}
