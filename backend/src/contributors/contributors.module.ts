import { type DynamicModule, Module } from '@nestjs/common';
import { ContributorStore } from './contributor';
import { ContributorsController } from './contributors.controller';
import { PostgresContributorStore } from './postgres-contributor-store';

@Module({ controllers: [ContributorsController] })
class ContributorsModule {}

export function createContributorsModule(databaseUrl: string): DynamicModule {
  return {
    module: ContributorsModule,
    providers: [
      {
        provide: ContributorStore,
        useFactory: () => new PostgresContributorStore(databaseUrl),
      },
    ],
  };
}
