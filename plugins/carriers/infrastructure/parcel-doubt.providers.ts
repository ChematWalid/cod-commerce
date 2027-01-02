import { ProductParcelFactsReader } from '@cod/plugin-catalog';
import { CodOrderDispatchReader, OrderStockReader } from '@cod/plugin-order-intake';
import {
  ActionStores,
  administratorIdOf,
  FOUND_PARCEL_ORDERS,
  type FoundParcelOrdersPort,
  ORDER_TIMELINE_WRITER,
  type OrderTimelineEntry,
  type OrderTimelineWriter,
  SettingsActivityAdapter,
} from '@cod/plugin-order-ops';
import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import {
  ACTIVITY_ACTIONS,
  ORDER_ACTIVITY_FIELDS,
  type PermissionKey,
  type TenantScope,
  toSnowflake,
} from '@cod/shared';
import type { Provider } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { RegisteredDispatchOrigins } from '../application/dispatch-origins.registry';
import { DoubtSettlement } from '../application/doubt-settlement';
import { OwnOrder } from '../application/own-order';
import { ParcelDoubtViews } from '../application/parcel-doubt-views';
import { ParcelSteps } from '../application/parcel-steps';
import { RegisteredReturnedGoods } from '../application/returned-goods-registry';
import { SentVersion } from '../application/sent-version';
import { SettleDoubtService } from '../application/settle-doubt.service';
import type { AnswerSaid, DoubtJournal, FollowJournal, ShortItems } from '../domain/ports/doubt.port';
import { CarrierAccountRepository } from './carrier-account.repository';
import { carrierSignals } from './carriers.signals';
import { OutboxDispatchAnnouncer } from './dispatch-announcer';
import { OrderOpsFulfilments } from './order-fulfilments.adapter';
import { isTrackingNumberTaken, ParcelRepository } from './parcel.repository';
import { contextOf } from './scope-context';
import { TenantScopedTransactions } from './tenant-scoped-transactions';

const SETTLE_DOUBT: PermissionKey = 'orders.parcels.settle-doubt';
const now = (): Date => new Date();

interface JournalEntry {
  readonly field: (typeof ORDER_ACTIVITY_FIELDS)[number];
  readonly summary: string;
}

const ENTRY_OF: Readonly<Record<Exclude<AnswerSaid['answer'], 'handledByHand'>, JournalEntry>> = {
  neverSent: { field: 'parcelNeverSent', summary: 'Parcel said never sent' },
  carrierHasIt: { field: 'parcelAtCarrier', summary: 'Parcel said at the carrier' },
};
const GOODS_BACK: JournalEntry = {
  field: 'parcelHandledGoodsBack',
  summary: 'Parcel dealt with by hand, its goods came back',
};
const GOODS_GONE: JournalEntry = {
  field: 'parcelHandledGoodsGone',
  summary: 'Parcel dealt with by hand, its goods did not come back',
};

function entryOf(said: AnswerSaid): JournalEntry {
  if (said.answer !== 'handledByHand') return ENTRY_OF[said.answer];
  return said.areGoodsBack ? GOODS_BACK : GOODS_GONE;
}

function byHandFactsOf(said: AnswerSaid): OrderTimelineEntry['payload'] {
  if (said.answer !== 'handledByHand') return {};
  const atLastCount = said.atLastCount.map(({ name, wasBack }) => ({ name, wasBack }));
  return {
    ...(said.note === null ? {} : { byHandNote: said.note }),
    ...(atLastCount.length === 0 ? {} : { atLastCount }),
  };
}

const memberOf =
  (administrators: AdministratorService) =>
  (scope: TenantScope): Promise<number | null> =>
    administratorIdOf(administrators, contextOf(scope));

const journalOf = (
  timeline: OrderTimelineWriter,
  activity: SettingsActivityAdapter,
  actorOf: (scope: TenantScope) => Promise<number | null>,
): DoubtJournal => ({
  answered: async (scope, { codOrderId, storeId }, said) => {
    const { field, summary } = entryOf(said);
    const changedFields = [field];
    await timeline.append(scope, {
      codOrderId,
      storeId,
      kind: 'edit',
      actorKind: 'staff',
      actorId: await actorOf(scope),
      payload: { changedFields, ...byHandFactsOf(said) },
    });
    await activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary,
      storeId,
      diff: { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields },
    });
  },
});

const followJournalOf = (timeline: OrderTimelineWriter): FollowJournal => ({
  followedAfterHand: async (scope, { codOrderId, storeId }) => {
    const payload = { changedFields: ['parcelFollowedAfterHand'] };
    await timeline.append(scope, { codOrderId, storeId, kind: 'edit', actorKind: 'system', payload });
  },
});

const shortItemsOf = (stock: OrderStockReader): ShortItems => ({
  of: async (scope, codOrderId) => {
    const lines = await stock.of(scope, [codOrderId]);
    return new Set(lines.filter(({ canLeave }) => !canLeave).map(({ variantId }) => variantId));
  },
});

const STEPS: Provider = {
  provide: ParcelSteps,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    transactions: TenantScopedTransactions,
    parcels: ParcelRepository,
    fulfilments: OrderOpsFulfilments,
    announcer: OutboxDispatchAnnouncer,
    origins: RegisteredDispatchOrigins,
  ) => new ParcelSteps({ transactions, parcels, fulfilments, announcer, origins, now }),
  inject: [
    TenantScopedTransactions,
    ParcelRepository,
    OrderOpsFulfilments,
    OutboxDispatchAnnouncer,
    RegisteredDispatchOrigins,
  ],
};

const OWN_ORDER: Provider = {
  provide: OwnOrder,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    orders: FoundParcelOrdersPort,
    steps: ParcelSteps,
    parcels: ParcelRepository,
    origins: RegisteredDispatchOrigins,
    ids: SnowflakeIdGeneratorPort,
  ) =>
    new OwnOrder({
      ...{ orders, steps, parcels, origins, signals: carrierSignals },
      nextId: () => ids.next(),
      isNumberTaken: isTrackingNumberTaken,
    }),
  inject: [FOUND_PARCEL_ORDERS, ParcelSteps, ParcelRepository, RegisteredDispatchOrigins, SNOWFLAKE_ID_GENERATOR],
};

const DOUBTS: Provider = {
  provide: DoubtSettlement,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    steps: ParcelSteps,
    parcels: ParcelRepository,
    accounts: CarrierAccountRepository,
    units: OrderOpsFulfilments,
    ownOrder: OwnOrder,
    timeline: OrderTimelineWriter,
  ) => new DoubtSettlement({ steps, parcels, accounts, units, ownOrder, journal: followJournalOf(timeline) }),
  inject: [
    ParcelSteps,
    ParcelRepository,
    CarrierAccountRepository,
    OrderOpsFulfilments,
    OwnOrder,
    ORDER_TIMELINE_WRITER,
  ],
};

const VERSION: Provider = {
  provide: SentVersion,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    parcels: ParcelRepository,
    accounts: CarrierAccountRepository,
    orders: CodOrderDispatchReader,
    products: ProductParcelFactsReader,
    returnedGoods: RegisteredReturnedGoods,
    adapters: CarrierAdapterRegistry,
  ) => new SentVersion({ parcels, accounts, orders, products, returnedGoods, adapters }),
  inject: [
    ParcelRepository,
    CarrierAccountRepository,
    CodOrderDispatchReader,
    ProductParcelFactsReader,
    RegisteredReturnedGoods,
    CarrierAdapterRegistry,
  ],
};

const VIEWS: Provider = {
  provide: ParcelDoubtViews,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    accounts: CarrierAccountRepository,
    adapters: CarrierAdapterRegistry,
    units: OrderOpsFulfilments,
    ownOrder: OwnOrder,
    steps: ParcelSteps,
  ) => new ParcelDoubtViews({ accounts, adapters, units, ownOrder, steps, now }),
  inject: [CarrierAccountRepository, CarrierAdapterRegistry, OrderOpsFulfilments, OwnOrder, ParcelSteps],
};

type SettleDeps = [
  ActionStores,
  CodOrderDispatchReader,
  ParcelRepository,
  CarrierAccountRepository,
  CarrierAdapterRegistry,
  DoubtSettlement,
  ParcelDoubtViews,
  SentVersion,
  OrderStockReader,
  OrderTimelineWriter,
  SettingsActivityAdapter,
  AdministratorService,
];

const SETTLE: Provider = {
  provide: SettleDoubtService,
  useFactory: (...deps: SettleDeps) => {
    const [
      stores,
      orders,
      parcels,
      accounts,
      adapters,
      doubts,
      views,
      version,
      stock,
      timeline,
      activity,
      administrators,
    ] = deps;
    const actorOf = memberOf(administrators);
    return new SettleDoubtService<RequestContext>({
      reach: { run: (ctx, work) => stores.run(ctx, SETTLE_DOUBT, work) },
      ...{ orders, parcels, accounts, adapters, doubts, views, version },
      journal: journalOf(timeline, activity, actorOf),
      memberOf: actorOf,
      shortItems: shortItemsOf(stock),
      signals: carrierSignals,
      isNumberTaken: isTrackingNumberTaken,
    });
  },
  inject: [
    ActionStores,
    CodOrderDispatchReader,
    ParcelRepository,
    CarrierAccountRepository,
    CarrierAdapterRegistry,
    DoubtSettlement,
    ParcelDoubtViews,
    SentVersion,
    OrderStockReader,
    ORDER_TIMELINE_WRITER,
    SettingsActivityAdapter,
    AdministratorService,
  ],
};

export const PARCEL_DOUBT_PROVIDERS: Provider[] = [STEPS, OWN_ORDER, DOUBTS, VERSION, VIEWS, SETTLE];
