import { OutboxService } from '@cod/plugin-platform-outbox';
import {
  DOMAIN_EVENT_NAMES,
  returnProcessedPayloadOf,
  returnReversedPayloadSchema,
  type TenantScope,
  toSnowflake,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ProcessedReturn, ReturnEvents, ReversedReturn } from '../domain/ports/return-processing.port';

/** {@link ReturnEvents} as outbox events (D5303, D6137), checked against the shared contract. */
@Injectable()
export class ReturnProcessedOutbox implements ReturnEvents {
  constructor(@Inject(OutboxService) private readonly outbox: Pick<OutboxService, 'add'>) {}

  async processed(scope: TenantScope, { record, order, lines, at }: ProcessedReturn): Promise<void> {
    const { id, storeId, parcelId, exchangeOrderId, kind } = record;
    const payload = returnProcessedPayloadOf({
      returnId: toSnowflake(id),
      codOrderId: toSnowflake(order.id),
      orderId: order.orderId,
      storeId: toSnowflake(storeId),
      parcelId: parcelId === null ? null : toSnowflake(parcelId),
      exchangeOrderId: exchangeOrderId === null ? null : toSnowflake(exchangeOrderId),
      kind,
      processedAt: at.toISOString(),
      lines,
    });
    const topic = DOMAIN_EVENT_NAMES.ReturnProcessed;
    await this.outbox.add(scope, { topic, aggregateId: order.id, storeId, dedupeKey: id, payload });
  }

  async reversed(scope: TenantScope, { record, endId, at }: ReversedReturn): Promise<void> {
    const { id: returnId, codOrderId, storeId } = record;
    const facts = { returnId, codOrderId, storeId, endId, recordedAt: at.toISOString() };
    const payload = returnReversedPayloadSchema.parse(facts);
    const topic = DOMAIN_EVENT_NAMES.ReturnReversed;
    await this.outbox.add(scope, { topic, aggregateId: codOrderId, storeId, dedupeKey: returnId, payload });
  }
}
