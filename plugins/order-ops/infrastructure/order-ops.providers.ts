import type { Provider } from '@nestjs/common';
import { TypeOrmCancelReasonStore } from './cancel-reason.repository';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { TypeOrmOrderCommentStore } from './order-comment.repository';
import { TypeOrmOrderEventStore } from './order-event.repository';
import { OrderEventsBootstrap } from './order-events-bootstrap';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';

/** The adapters of order-ops' store ports and the `order_event` retention registration. */
export const ORDER_OPS_PROVIDERS: Provider[] = [
  TypeOrmCancelReasonStore,
  TypeOrmCustomStatusStore,
  TypeOrmOrderSettingsStore,
  TypeOrmOrderCommentStore,
  TypeOrmOrderEventStore,
  OrderEventsBootstrap,
];
