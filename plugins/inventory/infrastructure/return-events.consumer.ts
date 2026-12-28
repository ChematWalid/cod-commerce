import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  type QueueName,
  returnProcessedPayloadSchema,
  returnReversedPayloadSchema,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ApplyReturnService, type ProcessedReturn } from '../application/apply-return.service';
import { ReverseReturnService, type ReversedReturn } from '../application/reverse-return.service';
import { RETURN_EVENT_TOPICS } from '../domain/constants';
import { StockEventSignals } from './stock-event.signals';

export const INVENTORY_RETURNS_CONSUMER = 'inventory-returns';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';

function processedReturnOf({ topic, payload }: OutboxDelivery): ProcessedReturn {
  const { data } = returnProcessedPayloadSchema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  const { returnId, codOrderId, storeId, parcelId, processedAt, lines } = data;
  return { returnId, codOrderId, storeId, parcelId, at: new Date(processedAt), lines };
}

function reversedReturnOf({ topic, payload }: OutboxDelivery): ReversedReturn {
  const { data } = returnReversedPayloadSchema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  const { returnId, codOrderId, storeId, endId, recordedAt } = data;
  return { returnId, codOrderId, storeId, endId, at: new Date(recordedAt) };
}

@Injectable()
export class ReturnEventsConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly returns: ApplyReturnService,
    private readonly reversals: ReverseReturnService,
    private readonly signals: StockEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: INVENTORY_RETURNS_CONSUMER,
      topics: RETURN_EVENT_TOPICS,
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      if (delivery.topic === 'return.reversed') await this.reversals.apply(scope, reversedReturnOf(delivery));
      else await this.returns.apply(scope, processedReturnOf(delivery));
    } catch (error: unknown) {
      this.signals.failed(delivery, error);
      throw error;
    }
  }
}
