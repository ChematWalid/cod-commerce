import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { describeFailure, quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS, RETURN_EVENT_TOPICS, STOCK_EVENT_TOPICS } from '../domain/constants';

const LOG_CONTEXT = 'Inventory';
const FAILURE_MAX_LENGTH = 200;

@Injectable()
export class StockEventSignals implements OnApplicationBootstrap {
  onApplicationBootstrap(): void {
    for (const topic of [...STOCK_EVENT_TOPICS, ...RETURN_EVENT_TOPICS]) this.count(topic, 0);
  }

  failed({ topic, businessId, outboxId, aggregateId }: OutboxDelivery, error: unknown): void {
    this.count(topic, 1);
    const facts = { businessId, codOrderId: aggregateId, outboxId, topic };
    const failure = describeFailure(error, FAILURE_MAX_LENGTH);
    Logger.error(JSON.stringify({ event: 'inventory.sync_failed', ...facts, failure }), LOG_CONTEXT);
  }

  private count(topic: string, failures: number): void {
    quietly(() => {
      metrics
        .getMeter(INVENTORY_METER_NAME)
        .createCounter(INVENTORY_METRICS.stockEventsFailed, { description: 'Order events stock could not follow' })
        .add(failures, { topic });
    });
  }
}
