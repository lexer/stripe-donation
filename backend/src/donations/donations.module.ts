import { type DynamicModule, Module } from '@nestjs/common';
import { DonationService } from './domain/donation-service';
import type { StripePaymentGateway } from './domain/payment-gateway';
import { PostgresDonationStore } from './persistence/postgres-donation-store';
import { DonationsController } from './transport/donations.controller';

export interface DonationDependencies {
  gateway: StripePaymentGateway;
}

@Module({ controllers: [DonationsController] })
class DonationsModule {}

export function createDonationsModule(
  databaseUrl: string,
  dependencies: DonationDependencies,
): DynamicModule {
  return {
    module: DonationsModule,
    providers: [
      {
        provide: PostgresDonationStore,
        useFactory: () => new PostgresDonationStore(databaseUrl),
      },
      {
        provide: DonationService,
        inject: [PostgresDonationStore],
        useFactory: (store: PostgresDonationStore) =>
          new DonationService(store, dependencies.gateway),
      },
    ],
  };
}
