import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  idSchema,
  isParcelEnd,
  type OutboxTopic,
  type QueueName,
  type StockReason,
  type TenantScope,
  TRACKING_STATUSES,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { OpenDueService } from '../../application/dues/open-due.service';
import { FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_REFUND_DUE_CONSUMER = 'finance-refund-due';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';
const SOURCE = 'refund-due';
const PARCEL_MOVED: OutboxTopic = 'parcel.status_changed';
const STOCK_MOVED: OutboxTopic = 'stock.movement_recorded';
const UNIT_FOUND: readonly StockReason[] = ['missing_found', 'missing_damaged'];

export const REFUND_TOPICS: readonly OutboxTopic[] = [
  PARCEL_MOVED,
  'parcel.end_corrected',
  'order.delivered',
  'order.returned',
  'return.processed',
  'return.reversed',
  'return.standing_changed',
  STOCK_MOVED,
];

const aboutOrderSchema = z.object({ codOrderId: idSchema });
const stockMovedSchema = z.object({ reason: z.string() });
const parcelMovedSchema = aboutOrderSchema.extend({ to: z.enum(TRACKING_STATUSES) });

function heardIn<T>(schema: z.ZodType<T>, { topic, payload }: OutboxDelivery): T {
  const { data } = schema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return data;
}

function orderToRefreshOf(delivery: OutboxDelivery): string | null {
  if (delivery.topic === PARCEL_MOVED) {
    const { codOrderId, to } = heardIn(parcelMovedSchema, delivery);
    return isParcelEnd(to) ? codOrderId : null;
  }
  if (delivery.topic === STOCK_MOVED) {
    const { reason } = heardIn(stockMovedSchema, delivery);
    if (!UNIT_FOUND.some((found) => found === reason)) return null;
  }
  return heardIn(aboutOrderSchema, delivery).codOrderId;
}

@Injectable()
export class RefundDueConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly dues: OpenDueService,
    private readonly signals: FinanceEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: FINANCE_REFUND_DUE_CONSUMER,
      topics: REFUND_TOPICS,
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      const codOrderId = orderToRefreshOf(delivery);
      const outcome = codOrderId === null ? 'ignored' : await this.dues.refresh(scope, codOrderId);
      await this.signals.handled(scope, SOURCE, outcome);
    } catch (error: unknown) {
      this.signals.failed(SOURCE, delivery, error);
      throw error;
    }
  }
}
