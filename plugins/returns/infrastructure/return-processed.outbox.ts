import { OutboxService } from '@cod/plugin-platform-outbox';
import { DOMAIN_EVENT_NAMES, returnProcessedPayloadOf, type TenantScope, toSnowflake } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ProcessedReturn, ReturnEvents } from '../domain/ports/return-processing.port';

/** {@link ReturnEvents} as one `return.processed` outbox event (D5303), checked against the shared contract. */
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
}
