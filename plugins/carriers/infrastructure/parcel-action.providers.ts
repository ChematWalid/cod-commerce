import type { Provider } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierCalls } from '../application/carrier-calls';
import { ParcelActionHandlers } from '../application/parcel-action-handlers';
import { ParcelActionHolds } from '../application/parcel-action-hold';
import { ParcelActionPurge } from '../application/parcel-action-purge.service';
import { ParcelActions } from '../application/parcel-actions.service';
import { RunParcelActionService } from '../application/run-parcel-action.service';
import { CarrierAccountRepository } from './carrier-account.repository';
import { carrierSignals } from './carriers.signals';
import { ParcelActionQueue } from './parcel-action.queue';
import { ParcelActionReconcileSource } from './parcel-action.reconcile-source';
import { ParcelActionRepository } from './parcel-action.repository';
import { ParcelActionScan } from './parcel-action.scan';
import { ParcelRepository } from './parcel.repository';
import { SettledParcelActionsAdapter } from './settled-parcel-actions.adapter';
import { TenantScopedTransactions } from './tenant-scoped-transactions';

const now = (): Date => new Date();

const STARTER: Provider = {
  provide: ParcelActions,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    actions: ParcelActionRepository,
    parcels: ParcelRepository,
    accounts: CarrierAccountRepository,
    adapters: CarrierAdapterRegistry,
    announcer: ParcelActionQueue,
  ) => new ParcelActions({ actions, parcels, accounts, adapters, announcer }),
  inject: [
    ParcelActionRepository,
    ParcelRepository,
    CarrierAccountRepository,
    CarrierAdapterRegistry,
    ParcelActionQueue,
  ],
};

const RUNNER: Provider = {
  provide: RunParcelActionService,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    transactions: TenantScopedTransactions,
    actions: ParcelActionRepository,
    handlers: ParcelActionHandlers,
    calls: CarrierCalls,
    parcels: ParcelRepository,
    queue: ParcelActionQueue,
  ) =>
    new RunParcelActionService({
      holds: new ParcelActionHolds({ transactions, actions, now }),
      handlers,
      calls,
      parcels,
      queue,
      signals: carrierSignals,
      now,
      random: Math.random,
    }),
  inject: [
    TenantScopedTransactions,
    ParcelActionRepository,
    ParcelActionHandlers,
    CarrierCalls,
    ParcelRepository,
    ParcelActionQueue,
  ],
};

/** What members ask carriers about parcels already there (P5.S2, D5214): the request side, the job and the purge. */
export const PARCEL_ACTION_PROVIDERS: Provider[] = [
  ParcelActionRepository,
  ParcelActionScan,
  ParcelActionQueue,
  ParcelActionHandlers,
  STARTER,
  RUNNER,
  ParcelActionReconcileSource,
  SettledParcelActionsAdapter,
  {
    provide: ParcelActionPurge,
    useFactory: (actions: SettledParcelActionsAdapter) => new ParcelActionPurge(actions),
    inject: [SettledParcelActionsAdapter],
  },
];
