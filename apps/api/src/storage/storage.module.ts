import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { LocalStorageDriver, S3StorageDriver, STORAGE_DRIVER, type StorageDriver } from './storage';

@Global()
@Module({
  providers: [
    {
      provide: STORAGE_DRIVER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): StorageDriver => {
        const driver = config.get('STORAGE_DRIVER', { infer: true });
        Logger.log(`Almacenamiento de fotos: ${driver}`, 'StorageModule');
        if (driver === 's3') {
          return new S3StorageDriver({
            endpoint: config.get('S3_ENDPOINT', { infer: true }),
            region: config.get('S3_REGION', { infer: true }),
            bucket: config.get('S3_BUCKET', { infer: true }),
            accessKeyId: config.get('S3_ACCESS_KEY', { infer: true }),
            secretAccessKey: config.get('S3_SECRET_KEY', { infer: true }),
            forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
          });
        }
        return new LocalStorageDriver(config.get('STORAGE_LOCAL_PATH', { infer: true }));
      },
    },
  ],
  exports: [STORAGE_DRIVER],
})
export class StorageModule {}
