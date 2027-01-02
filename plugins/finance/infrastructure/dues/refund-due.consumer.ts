import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  payloadOf,
} from '@cod/plugin-platform-outbox';
import { idSchema, isParcelEnd, type OutboxTopic, type TenantScope, TRACKING_STATUSES } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { OpenDueService } from '../../application/dues/open-due.service';
import { FINANCE_EVENTS_QUEUE, handleFinanceEvent } from '../finance-event.handling';
import { FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_REFUND_DUE_CONSUMER = 'finance-refund-due';
const SOURCE = 'refund-due';
const PARCEL_MOVED: OutboxTopic = 'parcel.status_changed';

export const REFUND_TOPICS: readonly OutboxTopic[] = [
  PARCEL_MOVED,
  'parcel.end_corrected',
  'order.delivered',
  'order.returned',
  'return.processed',
  'return.reversed',
  'return.standing_changed',
  'return.missing_settled',
  'order.acceptance_changed',
];

const aboutOrderSchema = z.object({ codOrderId: idSchema });
const parcelMovedSchema = aboutOrderSchema.extend({ to: z.enum(TRACKING_STATUSES) });

function orderToRefreshOf(delivery: OutboxDelivery): string | null {
  if (delivery.topic !== PARCEL_MOVED) return payloadOf(aboutOrderSchema, delivery).codOrderId;
  const { codOrderId, to } = payloadOf(parcelMovedSchema, delivery);
  return isParcelEnd(to) ? codOrderId : null;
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
      queue: FINANCE_EVENTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const heard = { signals: this.signals, source: SOURCE, delivery, scope } as const;
    return handleFinanceEvent(heard, async () => {
      const codOrderId = orderToRefreshOf(delivery);
      return codOrderId === null ? 'ignored' : this.dues.refresh(scope, codOrderId);
    });
  }
}
