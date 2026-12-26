export type AuthenticatedUserRole = 'user' | 'admin';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  role: AuthenticatedUserRole;
  isGuest: boolean;
  sessionId?: string;
}
