import { CarrierShipments, ParcelActions, ParcelRepository } from '@cod/plugin-carriers';
import { SettingsActivityAdapter } from '@cod/plugin-order-ops';
import { RequestTenantScope, requestContextOf, TenantTransaction } from '@cod/plugin-tenancy';
import { ACTIVITY_ACTIONS, toSnowflake } from '@cod/shared';
import type { Provider } from '@nestjs/common';
import { ApplyParcelEventService } from '../application/apply-parcel-event.service';
import { CarrierEventsService } from '../application/carrier-events.service';
import { ParcelEndIds } from '../application/parcel-end-ids.service';
import { RecordedEnds } from '../application/recorded-ends';
import type { ScopedTransactions, TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import { ParcelEndRepository } from './parcel-end.repository';
import { OutboxParcelEvents } from './parcel-events.outbox';
import { ParcelHistoryRepository } from './parcel-history.repository';
import { TrackedOrdersAdapter } from './tracked-orders.adapter';
import { trackingSignals } from './tracking.signals';

/** Tenancy's transaction, the tenant set in Postgres (ADR 0016 §6). */
export const scopedTransactions = (transactions: TenantTransaction): ScopedTransactions => ({
  run: (scope, work) => {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A tracking scope carries no request context');
    return transactions.run(ctx, scope, (tx) => work(new RequestTenantScope(tx, scope.businessId)));
  },
});

const markedLostActivityOf = ({ codOrderId, storeId }: TrackedParcel) => ({
  action: ACTIVITY_ACTIONS.ORDER_UPDATED,
  summary: 'Parcel marked lost',
  storeId,
  diff: { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields: ['parcelEnd' as const] },
});

/** The use case, wired to its adapters. */
export const APPLY_PARCEL_EVENT_PROVIDERS: Provider[] = [
  ParcelHistoryRepository,
  ParcelEndRepository,
  TrackedOrdersAdapter,
  OutboxParcelEvents,
  {
    provide: RecordedEnds,
    useFactory: (ends: ParcelEndRepository, history: ParcelHistoryRepository, orders: TrackedOrdersAdapter) =>
      new RecordedEnds({ ends, history, orders, signals: trackingSignals }),
    inject: [ParcelEndRepository, ParcelHistoryRepository, TrackedOrdersAdapter],
  },
  {
    provide: ParcelEndIds,
    useFactory: (parcels: ParcelRepository, orders: TrackedOrdersAdapter, ends: RecordedEnds) =>
      new ParcelEndIds({ parcels, orders, ends }),
    inject: [ParcelRepository, TrackedOrdersAdapter, RecordedEnds],
  },
  {
    provide: ApplyParcelEventService,
    // eslint-disable-next-line max-params -- Nest factory: one argument per collaborator
    useFactory: (
      transactions: TenantTransaction,
      parcels: ParcelRepository,
      actions: ParcelActions,
      orders: TrackedOrdersAdapter,
      history: ParcelHistoryRepository,
      ends: ParcelEndRepository,
      recordedEnds: RecordedEnds,
      events: OutboxParcelEvents,
      accounts: CarrierShipments,
      activity: SettingsActivityAdapter,
    ) =>
      new ApplyParcelEventService({
        transactions: scopedTransactions(transactions),
        parcels,
        accounts,
        actions: {
          hasOpenChange: async (scope, parcelId) =>
            (await actions.openFor(scope, [parcelId])).some(({ kind }) => kind !== 'refresh'),
        },
        orders,
        history,
        ends,
        recordedEnds,
        events,
        activity: { markedLost: (scope, parcel) => activity.recordOrder(scope, markedLostActivityOf(parcel)) },
        signals: trackingSignals,
        now: () => new Date(),
      }),
    inject: [
      TenantTransaction,
      ParcelRepository,
      ParcelActions,
      TrackedOrdersAdapter,
      ParcelHistoryRepository,
      ParcelEndRepository,
      RecordedEnds,
      OutboxParcelEvents,
      CarrierShipments,
      SettingsActivityAdapter,
    ],
  },
  {
    provide: CarrierEventsService,
    useFactory: (
      transactions: TenantTransaction,
      parcels: ParcelRepository,
      orders: TrackedOrdersAdapter,
      events: ApplyParcelEventService,
    ) =>
      new CarrierEventsService({
        transactions: scopedTransactions(transactions),
        parcels,
        orders,
        events,
        signals: trackingSignals,
      }),
    inject: [TenantTransaction, ParcelRepository, TrackedOrdersAdapter, ApplyParcelEventService],
  },
];
