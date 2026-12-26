import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { AuthCleanupService, AuthCleanupSummary } from './auth-cleanup.service';
import { AUTH_CLEANUP_QUEUE } from './bullmq.constants';

@Processor(AUTH_CLEANUP_QUEUE)
export class AuthCleanupProcessor extends WorkerHost {
  constructor(private readonly cleanupService: AuthCleanupService) {
    super();
  }

  async process(_job: Job): Promise<AuthCleanupSummary> {
    return this.cleanupService.runDailyCleanup();
  }
}
