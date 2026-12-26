import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { ENV_CONFIG, REDIS_CLIENT } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { RedisHealthRegistrar } from './redis-health.registrar';

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ENV_CONFIG],
      useFactory: (env: EnvConfig) => {
        // Fail fast on HTTP hot paths (BullMQ workers use its own connection with maxRetriesPerRequest: null).
        return new Redis(env.REDIS_URL!, {
          maxRetriesPerRequest: 2,
          commandTimeout: 2_000,
          connectTimeout: 5_000,
          disconnectTimeout: 500,
        });
      },
    },
    RedisHealthRegistrar,
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
