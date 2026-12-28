import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { describeFailure } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';

const LOG_CONTEXT = 'Inventory';
const FAILURE_MAX_LENGTH = 200;

@Injectable()
export class StockEventSignals {
  failed({ topic, businessId, outboxId, aggregateId }: OutboxDelivery, error: unknown): void {
    const facts = { businessId, codOrderId: aggregateId, outboxId, topic };
    const failure = describeFailure(error, FAILURE_MAX_LENGTH);
    Logger.error(JSON.stringify({ event: 'inventory.sync_failed', ...facts, failure }), LOG_CONTEXT);
  }
}
