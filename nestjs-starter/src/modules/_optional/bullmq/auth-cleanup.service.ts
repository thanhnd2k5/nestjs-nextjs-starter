import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface AuthCleanupSummary {
  deletedSessions: number;
  ranAt: string;
}

@Injectable()
export class AuthCleanupService {
  constructor(private readonly prisma: PrismaService) {}

  async runDailyCleanup(now = new Date()): Promise<AuthCleanupSummary> {
    // A revoked token is still needed for reuse detection until its original expiry.
    const { count } = await this.prisma.authSession.deleteMany({
      where: { expiresAt: { lt: now } },
    });
    return { deletedSessions: count, ranAt: now.toISOString() };
  }
}
