import type { Provider } from '@nestjs/common';
import { TypeOrmCancelReasonStore } from './cancel-reason.repository';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { ConsistencyCheckReader } from './consistency-check.reader';
import { TypeOrmOrderCommentStore } from './order-comment.repository';
import { TypeOrmOrderEventStore } from './order-event.repository';
import { OrderEventsBootstrap } from './order-events-bootstrap';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';
import { ORDER_OPS_SIGNALS } from '../domain/ports/order-signals.port';
import { orderOpsSignals } from './metrics/otel-order-ops-signals';
import { OrderMoveRecorder } from './vendure/order-move-recorder';
import { OrderOpsTransitions } from './vendure/order-ops-transitions';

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
  OrderOpsTransitions,
  ConsistencyCheckReader,
];
