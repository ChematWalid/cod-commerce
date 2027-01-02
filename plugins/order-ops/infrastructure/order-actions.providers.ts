import { OrderStockReader } from '@cod/plugin-order-intake';
import type { Provider } from '@nestjs/common';
import { ACTION_REACH } from '../application/action-caller';
import { CancelNeverSentService } from '../application/cancel-never-sent.service';
import { FOUND_PARCEL_ORDERS } from '../application/dispatch/found-parcel-orders.port';
import { ORDER_DISPATCH } from '../application/dispatch/order-dispatch.port';
import { OrderActionsService } from '../application/order-actions.service';
import { OrderCommentsService } from '../application/order-comments.service';
import { OrderStockService } from '../application/order-stock.service';
import { OrderTimelineService } from '../application/order-timeline.service';
import { ORDER_TIMELINE_WRITER, timelineWriterOf } from '../application/order-timeline-writer';
import type { OrderTimelineWriter } from '../domain/ports/order-event-store.port';
import { ActionReach } from './action-reach.adapter';
import { TypeOrmCancelReasonStore } from './cancel-reason.repository';
import { CodOrderRows } from './cod-order-rows.adapter';
import { ActingAdministrator } from './acting-administrator.adapter';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { DeviceTrustOutbox } from './device-trust.outbox';
import { TypeOrmOrderCommentStore } from './order-comment.repository';
import { TypeOrmOrderEventStore } from './order-event.repository';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';
import { RegisteredLiveParcels } from './live-parcel.registry';
import { OrderStoreChannels } from './order-store-channels';
import { PRE_CONFIRM_CHECKS, PreConfirmChecks } from './pre-confirm-checks';
import { SettingsActivityAdapter } from './settings-activity.adapter';
import { FOUND_EXCHANGE_REGISTRAR, RegisteredFoundExchanges } from './vendure/found-exchange.registry';
import { FoundParcelOrders } from './vendure/found-parcel-orders.adapter';
import { FulfilmentOpening } from './vendure/fulfilment-opening';
import { StockPreConfirmCheck } from './stock-pre-confirm.check';
import { OrderCancelLocks } from './vendure/order-cancel-locks';
import { OrderCash } from './vendure/order-cash';
import { OrderStockHold } from './vendure/order-stock-hold';
import { VendureOrderDispatch } from './vendure/order-dispatch.adapter';
import { VendureOrderMoves } from './vendure/order-move.adapter';

/** What the order actions use case is built over, in `inject` order. */
type ActionDeps = [
  CodOrderRows,
  VendureOrderMoves,
  PreConfirmChecks,
  DeviceTrustOutbox,
  TypeOrmCancelReasonStore,
  TypeOrmCustomStatusStore,
  TypeOrmOrderSettingsStore,
  SettingsActivityAdapter,
  OrderTimelineWriter,
  ActingAdministrator,
  TypeOrmOrderEventStore,
];

/** What the order comments use case is built over, in `inject` order. */
type CommentDeps = [
  CodOrderRows,
  TypeOrmOrderCommentStore,
  TypeOrmOrderEventStore,
  ActingAdministrator,
  SettingsActivityAdapter,
];

/**
 * The order actions, timeline and comments use cases over their adapters, the pre-confirm registrar (D4105) and the
 * timeline writer (P4.S4's assignment rows) other plugins inject.
 */
export const ORDER_ACTIONS_PROVIDERS: Provider[] = [
  OrderStoreChannels,
  { provide: ACTION_REACH, useClass: ActionReach },
  CodOrderRows,
  VendureOrderMoves,
  OrderStockHold,
  OrderCash,
  FulfilmentOpening,
  { provide: ORDER_DISPATCH, useClass: VendureOrderDispatch },
  RegisteredFoundExchanges,
  { provide: FOUND_EXCHANGE_REGISTRAR, useExisting: RegisteredFoundExchanges },
  { provide: FOUND_PARCEL_ORDERS, useClass: FoundParcelOrders },
  DeviceTrustOutbox,
  PreConfirmChecks,
  { provide: PRE_CONFIRM_CHECKS, useExisting: PreConfirmChecks },
  StockPreConfirmCheck,
  {
    provide: OrderStockService,
    useFactory: (orders: CodOrderRows, stock: OrderStockReader) => new OrderStockService({ orders, stock }),
    inject: [CodOrderRows, OrderStockReader],
  },
  {
    provide: ORDER_TIMELINE_WRITER,
    useFactory: (events: TypeOrmOrderEventStore) => timelineWriterOf(events),
    inject: [TypeOrmOrderEventStore],
  },
  {
    provide: OrderActionsService,
    useFactory: (...deps: ActionDeps) => {
      const [rows, moves, preConfirm, devices, reasons, statuses, settings, activity, timeline, administrator, merges] =
        deps;
      const ports = { orders: rows, flags: rows, moves, preConfirm, devices, reasons, statuses, settings, activity };
      return new OrderActionsService({ ...ports, timeline, administrator, merges });
    },
    inject: [
      CodOrderRows,
      VendureOrderMoves,
      PreConfirmChecks,
      DeviceTrustOutbox,
      TypeOrmCancelReasonStore,
      TypeOrmCustomStatusStore,
      TypeOrmOrderSettingsStore,
      SettingsActivityAdapter,
      ORDER_TIMELINE_WRITER,
      ActingAdministrator,
      TypeOrmOrderEventStore,
    ],
  },
  OrderCancelLocks,
  {
    provide: CancelNeverSentService,
    useFactory: (
      orders: CodOrderRows,
      locks: OrderCancelLocks,
      parcels: RegisteredLiveParcels,
      actions: OrderActionsService,
    ) => new CancelNeverSentService({ orders, locks, parcels, actions }),
    inject: [CodOrderRows, OrderCancelLocks, RegisteredLiveParcels, OrderActionsService],
  },
  ActingAdministrator,
  {
    provide: OrderTimelineService,
    useFactory: (orders: CodOrderRows, events: TypeOrmOrderEventStore) => new OrderTimelineService({ orders, events }),
    inject: [CodOrderRows, TypeOrmOrderEventStore],
  },
  {
    provide: OrderCommentsService,
    useFactory: (...[orders, comments, events, administrator, activity]: CommentDeps) =>
      new OrderCommentsService({ orders, comments, events, administrator, activity }),
    inject: [
      CodOrderRows,
      TypeOrmOrderCommentStore,
      TypeOrmOrderEventStore,
      ActingAdministrator,
      SettingsActivityAdapter,
    ],
  },
];
