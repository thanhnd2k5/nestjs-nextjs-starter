import { DynamicModule, ExecutionContext, Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerModule, ThrottlerModuleOptions } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import Redis from 'ioredis';
import {
  ENV_CONFIG,
  REDIS_CLIENT,
  THROTTLER_AUTH_GUEST,
  THROTTLER_DEFAULT,
  THROTTLE_GUEST_ROUTE_KEY,
} from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';

function createRouteOptInSkipIf(metadataKey: string) {
  const reflector = new Reflector();
  return (context: ExecutionContext): boolean => {
    const enabled = reflector.getAllAndOverride<boolean>(metadataKey, [
      context.getHandler(),
      context.getClass(),
    ]);
    return !enabled;
  };
}

@Module({})
export class AppThrottlerModule {
  static register(): DynamicModule {
    return {
      module: AppThrottlerModule,
      imports: [
        ThrottlerModule.forRootAsync({
          inject: [ENV_CONFIG, { token: REDIS_CLIENT, optional: true }],
          useFactory: (env: EnvConfig, redis?: Redis): ThrottlerModuleOptions => {
            const options: ThrottlerModuleOptions = {
              throttlers: [
                {
                  name: THROTTLER_DEFAULT,
                  ttl: env.THROTTLE_TTL,
                  limit: env.THROTTLE_LIMIT,
                },
                {
                  name: THROTTLER_AUTH_GUEST,
                  ttl: env.AUTH_GUEST_THROTTLE_TTL,
                  limit: env.AUTH_GUEST_THROTTLE_LIMIT,
                  skipIf: createRouteOptInSkipIf(THROTTLE_GUEST_ROUTE_KEY),
                },
              ],
            };

            if (env.FEATURE_REDIS && redis) {
              options.storage = new ThrottlerStorageRedisService(redis);
            }

            return options;
          },
        }),
      ],
      exports: [ThrottlerModule],
    };
  }
}
