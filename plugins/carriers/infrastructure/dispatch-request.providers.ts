import { CodOrderDispatchReader, OrderStockReader } from '@cod/plugin-order-intake';
import { ActionStores, administratorIdOf, SettingsActivityAdapter } from '@cod/plugin-order-ops';
import { ACTIVITY_ACTIONS, type PermissionKey, toSnowflake } from '@cod/shared';
import type { Provider } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { DispatchPlanner } from '../application/dispatch-plan';
import { DispatchService } from '../application/dispatch.service';
import { DispatchViewsService } from '../application/dispatch-views.service';
import { ParcelDoubtViews } from '../application/parcel-doubt-views';
import type { DispatchActivity } from '../domain/ports/dispatch-request.port';
import type { DispatchReach } from '../domain/ports/order-carrier.port';
import { STOCK_AVAILABILITY, type StockAvailability } from '../domain/ports/stock-availability.port';
import { CarrierAccountRepository } from './carrier-account.repository';
import { carrierSignals } from './carriers.signals';
import { DispatchBatchRepository } from './dispatch-batch.repository';
import { DispatchQueue } from './dispatch.queue';
import { GeoPlaces } from './geo-places.adapter';
import { OrderOpsFulfilments } from './order-fulfilments.adapter';
import { ParcelRepository } from './parcel.repository';

const DISPATCH: PermissionKey = 'orders.dispatch';

const reachOf = (stores: ActionStores): DispatchReach<RequestContext> => ({
  run: (ctx, work) => stores.run(ctx, DISPATCH, work),
});

const requesterOf =
  (administrators: AdministratorService) =>
  async (ctx: RequestContext): Promise<string | null> => {
    const id = await administratorIdOf(administrators, ctx);
    return id === null ? null : String(id);
  };

const activityOf = (activity: SettingsActivityAdapter): DispatchActivity => ({
  dispatchAsked: async (scope, orders) => {
    // One by one: they share the transaction's one connection.
    for (const { id, storeId } of orders) {
      await activity.recordOrder(scope, {
        action: ACTIVITY_ACTIONS.ORDER_UPDATED,
        summary: 'Order sent to a carrier',
        storeId,
        diff: { codOrderId: toSnowflake(id), from: null, to: null, changedFields: ['carrierAccountId'] },
      });
    }
  },
});

const PLANNER: Provider = {
  provide: DispatchPlanner,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    orders: CodOrderDispatchReader,
    parcels: ParcelRepository,
    accounts: CarrierAccountRepository,
    adapters: CarrierAdapterRegistry,
    places: GeoPlaces,
    stock: StockAvailability,
    units: OrderOpsFulfilments,
  ) => new DispatchPlanner({ orders, parcels, accounts, adapters, places, stock, units }),
  inject: [
    CodOrderDispatchReader,
    ParcelRepository,
    CarrierAccountRepository,
    CarrierAdapterRegistry,
    GeoPlaces,
    STOCK_AVAILABILITY,
    OrderOpsFulfilments,
  ],
};

const STARTER: Provider = {
  provide: DispatchService,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    stores: ActionStores,
    planner: DispatchPlanner,
    parcels: ParcelRepository,
    batches: DispatchBatchRepository,
    activity: SettingsActivityAdapter,
    queue: DispatchQueue,
    administrators: AdministratorService,
  ) =>
    new DispatchService<RequestContext>({
      reach: reachOf(stores),
      planner,
      parcels,
      batches,
      activity: activityOf(activity),
      queue,
      signals: carrierSignals,
      requesterOf: requesterOf(administrators),
    }),
  inject: [
    ActionStores,
    DispatchPlanner,
    ParcelRepository,
    DispatchBatchRepository,
    SettingsActivityAdapter,
    DispatchQueue,
    AdministratorService,
  ],
};

const VIEWS: Provider = {
  provide: DispatchViewsService,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    stores: ActionStores,
    orders: CodOrderDispatchReader,
    parcels: ParcelRepository,
    batches: DispatchBatchRepository,
    accounts: CarrierAccountRepository,
    doubts: ParcelDoubtViews,
    administrators: AdministratorService,
  ) =>
    new DispatchViewsService<RequestContext>({
      reach: reachOf(stores),
      orders,
      parcels,
      batches,
      accounts,
      doubts,
      requesterOf: requesterOf(administrators),
    }),
  inject: [
    ActionStores,
    CodOrderDispatchReader,
    ParcelRepository,
    DispatchBatchRepository,
    CarrierAccountRepository,
    ParcelDoubtViews,
    AdministratorService,
  ],
};

/** The request side of a dispatch, within the order actions' reach (D4117), and what members read of it. */
export const DISPATCH_REQUEST_PROVIDERS: Provider[] = [
  GeoPlaces,
  {
    provide: STOCK_AVAILABILITY,
    useFactory: (stock: OrderStockReader): StockAvailability => ({
      shortOrdersOf: async (scope, orders) => {
        const lines = await stock.of(
          scope,
          orders.map(({ id }) => id),
        );
        return new Set(lines.filter(({ canLeave }) => !canLeave).map(({ codOrderId }) => codOrderId));
      },
    }),
    inject: [OrderStockReader],
  },
  PLANNER,
  STARTER,
  VIEWS,
];
