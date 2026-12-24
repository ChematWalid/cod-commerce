import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { TenantTransaction } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { LateScanService } from '../application/late-scan.service';
import { scopedTransactions } from './apply-parcel-event.providers';
import { LateBusinessesAdapter } from './late-businesses.adapter';
import { trackingSignals } from './tracking.signals';

/** The late scan over tenancy's businesses and intake's order copies. */
export const LATE_SCAN_PROVIDERS: Provider[] = [
  LateBusinessesAdapter,
  {
    provide: LateScanService,
    useFactory: (businesses: LateBusinessesAdapter, transactions: TenantTransaction, rows: CodOrderTrackingWriter) => {
      const scoped = scopedTransactions(transactions);
      return new LateScanService({
        businesses,
        parcels: { flag: (scope, batch) => scoped.run(scope, (tx) => rows.flagLate(tx, batch)) },
        signals: {
          flagged: (stage, count) => {
            trackingSignals.flagged(stage, count);
          },
          failed: (businessId, error) => {
            const errorClass = error instanceof Error ? error.constructor.name : typeof error;
            Logger.error(JSON.stringify({ event: 'parcel.late_scan.failed', businessId, errorClass }), 'Tracking');
          },
        },
      });
    },
    inject: [LateBusinessesAdapter, TenantTransaction, CodOrderTrackingWriter],
  },
];
