import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createBackendModule } from './backend.module';
import type { DonationDependencies } from './donations/donations.module';
import { ApiExceptionFilter } from './errors/api-exception.filter';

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
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useBodyParser('json', { strict: false });
  return app;
}
