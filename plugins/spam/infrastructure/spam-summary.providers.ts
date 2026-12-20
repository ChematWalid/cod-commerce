import type { Provider } from '@nestjs/common';
import { DailySummary } from '../application/daily-summary.service';
import type { DailySummaryLedger, SummaryStoreDirectory } from '../application/ports/daily-summary.port';
import { HELD_ORDERS, type HeldOrdersPort } from '../application/ports/held-orders.port';
import { SettingsDailySummaryLedger } from './daily-summary.ledger';
import { logSummaryFailure } from './daily-summary.task';
import { TenancySummaryStores } from './tenancy-summary-stores';

/** The daily summary (P4.S5 Task 12): its store directory and ledger adapters, and the use case built from them. */
export const SPAM_SUMMARY_PROVIDERS: Provider[] = [
  TenancySummaryStores,
  SettingsDailySummaryLedger,
  {
    provide: DailySummary,
    useFactory: (stores: SummaryStoreDirectory, ledger: DailySummaryLedger, held: HeldOrdersPort) =>
      new DailySummary({
        stores,
        ledger,
        held,
        onFailure: (store, error) => {
          logSummaryFailure(store.storeId, store.scope.businessId, error);
        },
      }),
    inject: [TenancySummaryStores, SettingsDailySummaryLedger, HELD_ORDERS],
  },
];
