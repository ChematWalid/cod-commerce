import { OutboxService } from '@cod/plugin-platform-outbox';
import { orderEditedPayloadSchema, type OutboxTopic, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { OrderEdited, OrderEditedPublisher } from '../../application/edit/ports';

const TOPIC: OutboxTopic = 'order.edited';

/**
 * {@link OrderEditedPublisher} as an `order.edited` outbox event (D4310) about the `cod_order` row, in the caller's
 * transaction; the payload is checked against the shared contract first, so a bad one rolls the edit back.
 */
@Injectable()
export class OrderEditedOutbox implements OrderEditedPublisher {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async publish(scope: TenantScope, edited: OrderEdited): Promise<void> {
    const payload = orderEditedPayloadSchema.parse({ ...edited, actorKind: 'staff' });
    await this.outbox.add(scope, { topic: TOPIC, aggregateId: edited.codOrderId, storeId: edited.storeId, payload });
  }
}
