import { type DynamicModule, Module } from '@nestjs/common';
import { DonationCleanupService } from './donation-cleanup';
import type {
  DonationTestStore,
  TestPaymentCleanup,
} from './donation-test-administration';
import { DonationTestAdministrationController } from './donation-test-administration.controller';

@Module({ controllers: [DonationTestAdministrationController] })
class DonationTestAdministrationModule {}

export function createDonationTestAdministrationModule(
  store: DonationTestStore,
  payments: TestPaymentCleanup,
): DynamicModule {
  return {
    module: DonationTestAdministrationModule,
    providers: [
      {
        provide: DonationCleanupService,
        useFactory: () => new DonationCleanupService(store, payments),
      },
    ],
  };
}
