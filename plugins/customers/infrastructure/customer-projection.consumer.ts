import { type OutboxConsumer, OutboxConsumerRegistry, type OutboxDelivery } from '@cod/plugin-platform-outbox';
import {
  customerBannedPayloadSchema,
  idSchema,
  orderContactEditedPayloadSchema,
  orderEditedPayloadSchema,
  orderStatusChangedPayloadSchema,
  type OutboxTopic,
  parcelEndCorrectedPayloadSchema,
  parcelStatusChangedPayloadSchema,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { CustomerProjection, type ProjectionOutcome } from '../application/customer-projection.service';
import { CUSTOMERS_SIGNALS, type CustomersSignals } from '../application/ports/customers-signals.port';
import { CUSTOMER_PROJECTION_CONSUMER, CUSTOMERS_LOG_EVENTS, CUSTOMERS_SPANS } from '../domain/constants';

/** Order side effects run on this pool already (D4511): a recount is one aggregate read and one row write. */
const PROJECTION_QUEUE: QueueName = 'order-effects';
const LOG_CONTEXT = 'CustomerProjectionConsumer';

/**
 * The events whose payload names the order to recount: every state change (D4104), every edit of a total or of the
 * buyer's contact (D4310), and a parcel that did not end as recorded, which may move no state (D6134). A contact edit names no old phone; the nightly rebuild recounts it (D4714).
 */
const ORDER_PAYLOADS = {
  'order.status_changed': orderStatusChangedPayloadSchema,
  'order.edited': orderEditedPayloadSchema,
  'order.contact_edited': orderContactEditedPayloadSchema,
  'parcel.end_corrected': parcelEndCorrectedPayloadSchema,
} as const;

const isOrderPayloadTopic = (topic: OutboxTopic): topic is keyof typeof ORDER_PAYLOADS => topic in ORDER_PAYLOADS;

/** With `order.placed`, the order events cover each count. */
const PROJECTION_TOPICS: readonly OutboxTopic[] = [
  'order.placed',
  ...(Object.keys(ORDER_PAYLOADS) as (keyof typeof ORDER_PAYLOADS)[]),
  'parcel.status_changed',
  'customer.banned',
  'customer.unbanned',
];

/** What the projection does with a delivery: the order to recount, the phone to re-read, or nothing. */
type ProjectionWork = { readonly order: string } | { readonly phone: string } | null;

const log = (level: 'info' | 'warn' | 'error', fields: Record<string, unknown>): void => {
  Logger[level](JSON.stringify(fields), LOG_CONTEXT);
};

/**
 * A parcel changes a count only once it is delivered: a carrier may deliver an exchange staff cancelled, which moves no
 * state but is cash collected (P5.S3, case 12).
 */
function parcelWorkOf({ topic, payload }: OutboxDelivery): ProjectionWork | string {
  const parcel = parcelStatusChangedPayloadSchema.safeParse(payload);
  if (!parcel.success) return `the ${topic} payload is malformed`;
  return parcel.data.to === 'delivered' ? { order: parcel.data.codOrderId } : null;
}

/** The work of `delivery`, or the reason it can never run. Device bans are not a customer's (D4706). */
function workOf(delivery: OutboxDelivery): ProjectionWork | string {
  if (delivery.topic === 'order.placed') {
    const id = idSchema.safeParse(delivery.aggregateId);
    return id.success ? { order: id.data } : 'order.placed carries no order id';
  }
  if (delivery.topic === 'parcel.status_changed') return parcelWorkOf(delivery);
  if (isOrderPayloadTopic(delivery.topic)) {
    const payload = ORDER_PAYLOADS[delivery.topic].safeParse(delivery.payload);
    return payload.success ? { order: payload.data.codOrderId } : `the ${delivery.topic} payload is malformed`;
  }
  const ban = customerBannedPayloadSchema.safeParse(delivery.payload);
  if (!ban.success) return `the ${delivery.topic} payload is malformed`;
  return ban.data.phone === null ? null : { phone: ban.data.phone };
}

/**
 * Projects order and ban events onto `cod_customer` (D4700, D4706), in the delivery's transaction, so a failed write
 * rolls back with it and the outbox retries. A malformed payload is logged and counted as `parked`, then acknowledged: a retry would never succeed and a parked row would stay open for ever (the nightly rebuild recounts anyway).
 */
@Injectable()
export class CustomerProjectionConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    @Inject(CustomerProjection) private readonly projection: CustomerProjection,
    @Inject(CUSTOMERS_SIGNALS) private readonly signals: CustomersSignals,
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

  /** Handles one delivery in its transaction, in a span; `scope` is the delivery's business. */
  handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    return this.signals.traced(CUSTOMERS_SPANS.projection, () => this.deliver(delivery, scope));
  }

  private async deliver(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const ids = { outboxId: delivery.outboxId, businessId: delivery.businessId, topic: delivery.topic };
    const work = workOf(delivery);
    if (typeof work === 'string') {
      log('warn', { event: CUSTOMERS_LOG_EVENTS.projectionParked, ...ids });
      this.signals.projectionEvent('parked');
      return;
    }
    try {
      const outcome = await this.apply(scope, work);
      if (outcome === 'skipped') log('info', { event: CUSTOMERS_LOG_EVENTS.projectionSkipped, ...ids });
      this.signals.projectionEvent(outcome);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      log('error', { event: CUSTOMERS_LOG_EVENTS.projectionFailed, ...ids, attempt: delivery.attempt, errorClass });
      this.signals.projectionEvent('failed');
      throw error;
    }
  }

  /** Runs the work; a device ban or a parcel not yet delivered is nothing to count. */
  private async apply(scope: TenantScope, work: ProjectionWork): Promise<ProjectionOutcome> {
    if (work === null) return 'skipped';
    if ('order' in work) return this.projection.orderChanged(scope, work.order);
    await this.projection.banChanged(scope, work.phone);
    return 'applied';
  }
}
