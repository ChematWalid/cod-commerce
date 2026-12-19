import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  customerBannedPayloadSchema,
  idSchema,
  orderStatusChangedPayloadSchema,
  type OutboxTopic,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { CustomerProjection } from '../application/customer-projection.service';
import { CUSTOMER_PROJECTION_CONSUMER, CUSTOMERS_LOG_EVENTS } from '../domain/constants';

/** Order side effects run on this pool already (D4511): a recount is one aggregate read and one row write. */
const PROJECTION_QUEUE: QueueName = 'order-effects';
const LOG_CONTEXT = 'CustomerProjectionConsumer';

/**
 * Every order state change publishes `order.status_changed` (D4104), so with `order.placed` it covers each count.
 * shortcut: P4.S3's `order.edited` and `order.contact_edited` are not on `phase/P4` yet; the nightly rebuild covers
 * them until they are added here.
 */
const PROJECTION_TOPICS: readonly OutboxTopic[] = [
  'order.placed',
  'order.status_changed',
  'customer.banned',
  'customer.unbanned',
];

/** What the projection does with a delivery: the order to recount, the phone to re-read, or nothing. */
type ProjectionWork = { readonly order: string } | { readonly phone: string } | null;

const log = (level: 'info' | 'warn' | 'error', fields: Record<string, unknown>): void => {
  Logger[level](JSON.stringify(fields), LOG_CONTEXT);
};

/** The work of `delivery`, or the reason it can never run. Device bans are not a customer's (D4706). */
function workOf(delivery: OutboxDelivery): ProjectionWork | string {
  if (delivery.topic === 'order.placed') {
    const id = idSchema.safeParse(delivery.aggregateId);
    return id.success ? { order: id.data } : 'order.placed carries no order id';
  }
  if (delivery.topic === 'order.status_changed') {
    const payload = orderStatusChangedPayloadSchema.safeParse(delivery.payload);
    return payload.success ? { order: payload.data.codOrderId } : 'the order.status_changed payload is malformed';
  }
  const ban = customerBannedPayloadSchema.safeParse(delivery.payload);
  if (!ban.success) return `the ${delivery.topic} payload is malformed`;
  return ban.data.phone === null ? null : { phone: ban.data.phone };
}

/**
 * Projects order and ban events onto `cod_customer` (D4700, D4706), in the delivery's transaction, so a failed write
 * rolls back with it and the outbox retries. A malformed payload is parked: a retry would never succeed.
 */
@Injectable()
export class CustomerProjectionConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    @Inject(CustomerProjection) private readonly projection: CustomerProjection,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: CUSTOMER_PROJECTION_CONSUMER,
      topics: [...PROJECTION_TOPICS],
      queue: PROJECTION_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  /** Handles one delivery in its transaction; `scope` is the delivery's business. */
  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const ids = { outboxId: delivery.outboxId, businessId: delivery.businessId, topic: delivery.topic };
    const work = workOf(delivery);
    if (typeof work === 'string') {
      log('warn', { event: CUSTOMERS_LOG_EVENTS.projectionParked, ...ids });
      throw new OutboxParkError(work);
    }
    if (work === null) return;
    try {
      if ('phone' in work) {
        await this.projection.banChanged(scope, work.phone);
        return;
      }
      const outcome = await this.projection.orderChanged(scope, work.order);
      if (outcome === 'skipped') log('info', { event: CUSTOMERS_LOG_EVENTS.projectionSkipped, ...ids });
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      log('error', { event: CUSTOMERS_LOG_EVENTS.projectionFailed, ...ids, attempt: delivery.attempt, errorClass });
      throw error;
    }
  }
}
