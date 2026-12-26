import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { AUTH_CLEANUP_JOB, AUTH_CLEANUP_QUEUE } from './bullmq.constants';

/**
 * Registers a single daily cron job (03:00 UTC) so Neon Postgres can scale to zero
 * between traffic windows without periodic polling waking the compute.
 */
@Injectable()
export class AuthCleanupScheduler implements OnModuleInit {
  private readonly logger = new Logger(AuthCleanupScheduler.name);

  constructor(
    @InjectQueue(AUTH_CLEANUP_QUEUE) private readonly queue: Queue,
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.env.NODE_ENV === 'test' || this.env.APP_MODE === 'api') {
      return;
    }

    try {
      await this.queue.upsertJobScheduler(
        AUTH_CLEANUP_JOB,
        { pattern: '0 3 * * *', tz: 'UTC' },
        {
          name: AUTH_CLEANUP_JOB,
          opts: {
            removeOnComplete: 10,
            removeOnFail: 20,
          },
        },
      );
      this.logger.log('Scheduled daily auth cleanup job (03:00 UTC).');
    } catch (error) {
      this.logger.error(`Failed to register auth cleanup scheduler: ${(error as Error).message}`);
      throw error;
    }
  }
}
