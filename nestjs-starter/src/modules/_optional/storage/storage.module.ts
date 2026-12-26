import { Global, Inject, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  DeleteObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { HealthIndicatorRegistry } from '@/infrastructure/health/health-indicator.registry';

@Injectable()
export class StorageService implements OnModuleInit, OnModuleDestroy {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(
    @Inject(ENV_CONFIG) env: EnvConfig,
    private readonly health: HealthIndicatorRegistry,
  ) {
    this.bucket = env.STORAGE_BUCKET!;
    this.client = new S3Client({
      endpoint: env.STORAGE_ENDPOINT!,
      region: env.STORAGE_REGION,
      forcePathStyle: env.STORAGE_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.STORAGE_ACCESS_KEY_ID!,
        secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY!,
      },
    });
  }

  onModuleInit() {
    this.health.register(async () => {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), {
          abortSignal: AbortSignal.timeout(3000),
        });
        return { storage: { status: 'up' as const } };
      } catch {
        return { storage: { status: 'down' as const } };
      }
    });
  }

  onModuleDestroy() {
    this.client.destroy();
  }

  async put(key: string, body: Buffer, contentType = 'application/octet-stream') {
    const result = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'private, no-store',
      }),
    );
    return { key, size: body.length, etag: result.ETag };
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
        return false;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
