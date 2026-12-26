import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorResult,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '@/common/decorators/public.decorator';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { HealthIndicatorRegistry } from './health-indicator.registry';

@SkipThrottle()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly memory: MemoryHealthIndicator,
    private readonly registry: HealthIndicatorRegistry,
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
  ) {}

  /**
   * Lightweight liveness probe (DB-free and Redis-free).
   * Safe for Docker HEALTHCHECK and uptime monitors — never prevents Neon scale-to-zero.
   */
  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness check (DB-free, safe for Neon scale-to-zero)' })
  @HealthCheck()
  check() {
    return this.liveness();
  }

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'Liveness check alias (DB-free)' })
  @HealthCheck()
  live() {
    return this.liveness();
  }

  /**
   * Deep readiness probe — runs registered DB, Redis and storage indicators.
   * Call on deploy verification or manual ops checks, not every 30s on serverless DBs.
   */
  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Readiness check (checks Postgres, Redis, storage)' })
  @HealthCheck()
  ready() {
    const checks: Array<() => Promise<HealthIndicatorResult>> = [...this.registry.getAll()];

    if (this.env.NODE_ENV !== 'test') {
      checks.unshift(() => this.memory.checkHeap('memory_heap', 512 * 1024 * 1024));
    }

    return this.health.check(checks).then((result) => ({
      ...result,
      version: this.env.APP_VERSION,
      app: this.env.APP_NAME,
    }));
  }

  private liveness() {
    const checks: Array<() => Promise<HealthIndicatorResult>> = [];
    if (this.env.NODE_ENV !== 'test') {
      checks.push(() => this.memory.checkHeap('memory_heap', 512 * 1024 * 1024));
    }

    return this.health.check(checks).then((result) => ({
      ...result,
      version: this.env.APP_VERSION,
      app: this.env.APP_NAME,
      mode: this.env.APP_MODE,
    }));
  }
}
