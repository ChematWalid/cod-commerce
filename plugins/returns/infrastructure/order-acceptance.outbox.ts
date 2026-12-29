import { OutboxService } from '@cod/plugin-platform-outbox';
import { DOMAIN_EVENT_NAMES, orderAcceptanceChangedPayloadSchema, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { AcceptanceChange, AcceptanceEvents } from '../domain/ports/acceptance.port';

@Injectable()
export class OrderAcceptanceOutbox implements AcceptanceEvents {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async accepted(tx: TenantScope, { changeId, order, standing, at }: AcceptanceChange): Promise<void> {
    const { id: codOrderId, orderId, storeId } = order;
    const { acceptanceId } = standing;
    const facts = { changeId, codOrderId, orderId, storeId, acceptanceId, recordedAt: at.toISOString() };
    const payload = orderAcceptanceChangedPayloadSchema.parse(facts);
    const topic = DOMAIN_EVENT_NAMES.OrderAcceptanceChanged;
    await this.outbox.add(tx, { topic, aggregateId: codOrderId, storeId, dedupeKey: changeId, payload });
  }
}
