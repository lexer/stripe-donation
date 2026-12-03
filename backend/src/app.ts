import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createBackendModule } from './backend.module';
import type { DonationDependencies } from './donations/donations.module';

export async function createBackend(
  databaseUrl: string,
  dependencies: DonationDependencies,
) {
  const app = await NestFactory.create<NestExpressApplication>(
    createBackendModule(databaseUrl, dependencies),
    {
      logger: false,
    },
  );
  app.useBodyParser('json', { strict: false });
  return app;
}
