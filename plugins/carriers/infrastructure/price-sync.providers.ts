import { asOperationContext, CarrierSyncService } from '@cod/plugin-delivery-pricing';
import { toSnowflake } from '@cod/shared';
import type { FactoryProvider } from '@nestjs/common';
import { CarrierCalls } from '../application/carrier-calls';
import { PriceSyncService } from '../application/price-sync.service';
import { CarrierAccountDirectory } from './carrier-account-directory';
import { CarrierAccountRepository } from './carrier-account.repository';
import { priceSyncSignalsOn } from './price-sync.signals';
import { contextOf } from './scope-context';
import { CarrierWorkerScopes } from './worker-scopes';

/** {@link PriceSyncService} over the accounts, the guarded call and delivery-pricing's own sync. */
export const PRICE_SYNC_PROVIDER: FactoryProvider<PriceSyncService> = {
  provide: PriceSyncService,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    due: CarrierAccountDirectory,
    scopes: CarrierWorkerScopes,
    accounts: CarrierAccountRepository,
    calls: CarrierCalls,
    sync: CarrierSyncService,
  ) =>
    new PriceSyncService({
      due,
      scopes,
      accounts,
      calls,
      prices: {
        syncAccount: (scope, accountId) =>
          sync.syncAccount(asOperationContext(contextOf(scope)), scope, toSnowflake(accountId)),
      },
      signals: priceSyncSignalsOn(),
      now: () => new Date(),
    }),
  inject: [CarrierAccountDirectory, CarrierWorkerScopes, CarrierAccountRepository, CarrierCalls, CarrierSyncService],
};
