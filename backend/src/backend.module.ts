import { type DynamicModule, Module } from '@nestjs/common';
import { createContributorsModule } from './contributors/contributors.module';
import {
  createDonationsModule,
  type DonationDependencies,
} from './donations/donations.module';
import { PostgresReadiness } from './readiness/postgres-readiness';
import { ReadinessController } from './readiness/readiness.controller';

@Module({ controllers: [ReadinessController] })
class BackendModule {}

export function createBackendModule(
  databaseUrl: string,
  dependencies: DonationDependencies,
): DynamicModule {
  return {
    module: BackendModule,
    imports: [
      createContributorsModule(databaseUrl),
      createDonationsModule(databaseUrl, dependencies),
    ],
    providers: [
      {
        provide: PostgresReadiness,
        useFactory: () => new PostgresReadiness(databaseUrl),
      },
    ],
  };
}
