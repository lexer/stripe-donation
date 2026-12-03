import { type DynamicModule, Module } from '@nestjs/common';
import { createContributorsModule } from './contributors/contributors.module';
import { PostgresReadiness } from './readiness/postgres-readiness';
import { ReadinessController } from './readiness/readiness.controller';

@Module({ controllers: [ReadinessController] })
class BackendModule {}

export function createBackendModule(databaseUrl: string): DynamicModule {
  return {
    module: BackendModule,
    imports: [createContributorsModule(databaseUrl)],
    providers: [
      {
        provide: PostgresReadiness,
        useFactory: () => new PostgresReadiness(databaseUrl),
      },
    ],
  };
}
