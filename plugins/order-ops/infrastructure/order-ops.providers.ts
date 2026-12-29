import type { Provider } from '@nestjs/common';
import { ORDER_OPS_METER } from '../domain/ports/order-ops-meter.port';
import { TypeOrmCancelReasonStore } from './cancel-reason.repository';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { ConsistencyCheckReader } from './consistency-check.reader';
import { PackUnitsReader } from './pack-units.reader';
import { OtelOrderOpsMeter } from './order-ops.metrics';
import { TypeOrmOrderCommentStore } from './order-comment.repository';
import { TypeOrmOrderEventStore } from './order-event.repository';
import { OrderEventsBootstrap } from './order-events-bootstrap';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';
import { ORDER_OPS_SIGNALS } from '../domain/ports/order-signals.port';
import { orderOpsSignals } from './metrics/otel-order-ops-signals';
import { FULFILMENT_PLACES_REGISTRAR, RegisteredFulfilmentPlaces } from './fulfilment-places.registry';
import { LIVE_PARCEL_REGISTRAR, RegisteredLiveParcels } from './live-parcel.registry';
import { FulfilmentCancelGuard } from './vendure/fulfilment-cancel-guard';
import { FulfilmentPlacing } from './vendure/fulfilment-placing';
import { FulfilmentStockQueue } from './vendure/fulfilment-stock-queue';
import { GoodsMoveRecorder } from './vendure/goods-move-recorder';
import { OrderMoveRecorder } from './vendure/order-move-recorder';
import { OrderMoveUses } from './vendure/order-move-uses';
import { OrderOpsTransitions } from './vendure/order-ops-transitions';
import { SaleWithinHold } from './vendure/sale-within-hold';
import { SoldUnitsGuard } from './vendure/sold-units-guard';

/** The adapters of order-ops' store ports, the `order_event` retention registration and the process hooks. */
export const ORDER_OPS_PROVIDERS: Provider[] = [
  { provide: ORDER_OPS_SIGNALS, useValue: orderOpsSignals },
  TypeOrmCancelReasonStore,
  TypeOrmCustomStatusStore,
  TypeOrmOrderSettingsStore,
  TypeOrmOrderCommentStore,
  TypeOrmOrderEventStore,
  OrderEventsBootstrap,
  OrderMoveRecorder,
  RegisteredLiveParcels,
  { provide: LIVE_PARCEL_REGISTRAR, useExisting: RegisteredLiveParcels },
  RegisteredFulfilmentPlaces,
  { provide: FULFILMENT_PLACES_REGISTRAR, useExisting: RegisteredFulfilmentPlaces },
  FulfilmentPlacing,
  FulfilmentCancelGuard,
  FulfilmentStockQueue,
  GoodsMoveRecorder,
  SaleWithinHold,
  SoldUnitsGuard,
  OrderMoveUses,
  OrderOpsTransitions,
  ConsistencyCheckReader,
  PackUnitsReader,
  { provide: ORDER_OPS_METER, useClass: OtelOrderOpsMeter },
];
