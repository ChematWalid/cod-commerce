import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { describeFailure } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { INVENTORY_FAILURE_MAX_LENGTH } from '../domain/constants';

const LOG_CONTEXT = 'Inventory';

@Injectable()
export class StockEventSignals {
  failed({ topic, businessId, outboxId, aggregateId }: OutboxDelivery, error: unknown): void {
    const facts = { businessId, codOrderId: aggregateId, outboxId, topic };
    const failure = describeFailure(error, INVENTORY_FAILURE_MAX_LENGTH);
    Logger.error(JSON.stringify({ event: 'inventory.sync_failed', ...facts, failure }), LOG_CONTEXT);
  }
}
