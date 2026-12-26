import { SetMetadata } from '@nestjs/common';
import { AuthenticatedUserRole } from '../types/authenticated-user';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: AuthenticatedUserRole[]) => SetMetadata(ROLES_KEY, roles);
