import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { getEnvConfig } from '@/config/env.loader';
import { StorageService } from '@/modules/_optional/storage/storage.module';
import { createTestApp } from '../helpers/create-test-app';

describe('AppController (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    app = await createTestApp();
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
  });

  if (getEnvConfig().FEATURE_STORAGE) {
    it('writes, checks and removes a private test object', async () => {
      const storage = app.get(StorageService);
      const key = 'test/' + randomUUID();
      try {
        const result = await storage.put(key, Buffer.from('starter'));
        expect(result.size).toBe(7);
        expect(await storage.exists(key)).toBe(true);
      } finally {
        await storage.delete(key);
      }
      expect(await storage.exists(key)).toBe(false);
    });
  }

  it('GET / returns app info', async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; data: { name: string } };
    expect(body.success).toBe(true);
    expect(body.data.name).toBe(process.env.APP_NAME ?? 'nestjs-starter');
  });

  it('GET /health returns DB-free liveness status', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe('ok');
  });

  it('GET /health/live returns DB-free liveness status', async () => {
    const res = await fetch(`${baseUrl}/health/live`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe('ok');
  });

  it('GET /health/ready returns readiness status', async () => {
    const res = await fetch(`${baseUrl}/health/ready`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe('ok');
  });
});
