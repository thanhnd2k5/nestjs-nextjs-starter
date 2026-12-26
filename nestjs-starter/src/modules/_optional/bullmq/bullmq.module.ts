import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module } from '@nestjs/common';
import type Redis from 'ioredis';
import { ENV_CONFIG, REDIS_CLIENT } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { AuthCleanupProcessor } from './auth-cleanup.processor';
import { AuthCleanupScheduler } from './auth-cleanup.scheduler';
import { AuthCleanupService } from './auth-cleanup.service';
import { AUTH_CLEANUP_QUEUE, DEFAULT_QUEUE } from './bullmq.constants';

@Module({})
export class BullMqModule {
  static register(env: EnvConfig): DynamicModule {
    const runWorkers = env.FEATURE_AUTH && env.APP_MODE !== 'api' && env.NODE_ENV !== 'test';

    return {
      module: BullMqModule,
      imports: [
        BullModule.forRootAsync({
          inject: [ENV_CONFIG, REDIS_CLIENT],
          useFactory: (config: EnvConfig, redis: Redis) => ({
            // Producers share the bounded HTTP client. Workers need dedicated blocking connections.
            connection: runWorkers ? { url: config.REDIS_URL! } : redis,
          }),
        }),
        BullModule.registerQueue({ name: DEFAULT_QUEUE }, { name: AUTH_CLEANUP_QUEUE }),
      ],
      providers: [
        ...(runWorkers ? [AuthCleanupService, AuthCleanupProcessor, AuthCleanupScheduler] : []),
      ],
      exports: [BullModule],
    };
  }
}
