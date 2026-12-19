import { OutboxService } from '@cod/plugin-platform-outbox';
import {
  orderContactEditedPayloadSchema,
  orderEditedPayloadSchema,
  type OutboxTopic,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { OrderContactEdited, OrderEdited, OrderEditedPublisher } from '../../application/edit/ports';

const TOPIC: OutboxTopic = 'order.edited';
const CONTACT_TOPIC: OutboxTopic = 'order.contact_edited';

/**
 * {@link OrderEditedPublisher} as `order.edited` and `order.contact_edited` outbox events (D4310) about the `cod_order`
 * row, in the caller's transaction; each payload is checked against the shared contract first, so a bad one rolls the
 * edit back.
 */
@Injectable()
export class OrderEditedOutbox implements OrderEditedPublisher {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async publish(scope: TenantScope, edited: OrderEdited): Promise<void> {
    const payload = orderEditedPayloadSchema.parse({ ...edited, actorKind: 'staff' });
    await this.outbox.add(scope, { topic: TOPIC, aggregateId: edited.codOrderId, storeId: edited.storeId, payload });
  }

  async contactEdited(scope: TenantScope, edited: OrderContactEdited): Promise<void> {
    const payload = orderContactEditedPayloadSchema.parse(edited);
    const { codOrderId: aggregateId, storeId } = edited;
    await this.outbox.add(scope, { topic: CONTACT_TOPIC, aggregateId, storeId, payload });
  }
}
