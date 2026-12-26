import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

/**
 * Standalone BullMQ worker entrypoint (no HTTP listener).
 * Set APP_MODE=worker for the worker service.
 */
async function bootstrapWorker() {
  if (process.env.APP_MODE !== 'worker') throw new Error('Set APP_MODE=worker');
  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  app.enableShutdownHooks();

  const logger = app.get(Logger);
  app.useLogger(logger);
  logger.log('Queue worker context started');
}

bootstrapWorker().catch((error: unknown) => {
  console.error('Failed to start worker:', error);
  process.exit(1);
});
