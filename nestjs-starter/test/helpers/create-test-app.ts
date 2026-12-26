import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '@/app.module';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { configureApp } from '@/bootstrap/configure-app';

export async function createTestApp(): Promise<INestApplication> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication({ bufferLogs: true });
  app.enableShutdownHooks();

  const env = app.get<EnvConfig>(ENV_CONFIG);
  configureApp(app, env);

  await app.init();
  await app.listen(0, '127.0.0.1');

  const originalClose = app.close.bind(app);
  app.close = async () => {
    const server = app.getHttpServer() as { closeAllConnections?: () => void };
    server.closeAllConnections?.();
    await originalClose();
  };

  return app;
}
