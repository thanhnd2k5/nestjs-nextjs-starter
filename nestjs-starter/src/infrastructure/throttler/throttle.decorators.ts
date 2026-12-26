import { SetMetadata } from '@nestjs/common';
import { THROTTLE_GUEST_ROUTE_KEY } from '@/config/config.constants';

/** Opt-in to the strict guest-auth rate limit (`AUTH_GUEST_THROTTLE_*` env vars). */
export const ThrottleGuestAuth = () => SetMetadata(THROTTLE_GUEST_ROUTE_KEY, true);
