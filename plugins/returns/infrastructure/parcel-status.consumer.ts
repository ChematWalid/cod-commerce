import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  orderOutcomePayloadSchema,
  type OutboxTopic,
  parcelStatusChangedPayloadSchema,
  type QueueName,
  type TenantScope,
} from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { type EndedParcel, OpenReturnService } from '../application/open-return.service';
import { failureOf } from '../domain/errors';
import type { OpenFailure } from '../domain/ports/returned-orders.port';
import { ReturnsSignals } from './returns.signals';

/** The consumer's name: part of every delivery's job id. */
export const RETURNS_CONSUMER_NAME = 'returns-open';
const RETURNS_QUEUE: QueueName = 'order-effects';
const TOPICS: readonly OutboxTopic[] = ['parcel.status_changed', 'order.delivered', 'order.returned'];

/** How a parcel ended. */
type ParcelEnd = 'delivered' | 'returned';

/** An event as returns hear it; a parcel still on its way has no `end`. */
interface HeardParcel {
  readonly end: ParcelEnd | null;
  readonly parcel: EndedParcel;
}

const isEnd = (status: string): status is ParcelEnd => status === 'delivered' || status === 'returned';

/** What the delivery says, or null when it is malformed. */
function heardOf({ topic, payload }: OutboxDelivery): HeardParcel | null {
  if (topic === 'parcel.status_changed') {
    const { data } = parcelStatusChangedPayloadSchema.safeParse(payload);
    if (data === undefined) return null;
    const { codOrderId, storeId, parcelId, at, to } = data;
    return { end: isEnd(to) ? to : null, parcel: { codOrderId, storeId, parcelId, at: new Date(at) } };
  }
  const { data } = orderOutcomePayloadSchema.safeParse(payload);
  if (data === undefined) return null;
  const { codOrderId, storeId, at } = data;
  const end = topic === 'order.returned' ? 'returned' : 'delivered';
  return { end, parcel: { codOrderId, storeId, parcelId: null, at: new Date(at) } };
}

/**
 * Opens returns from what became of parcels (D5311): one that came back opens its order's `undelivered` return, one
 * that ended settles the return planned for its exchange. The order's own events are heard beside the parcel's, since
 * an administrator can move an order with no parcel event (R3); both for one order open one return. Everything runs in
 * the delivery's transaction with its business, so a repeat changes nothing. A malformed delivery is parked.
 */
@Injectable()
export class ParcelStatusConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly returns: OpenReturnService<RequestContext>,
    private readonly signals: ReturnsSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: RETURNS_CONSUMER_NAME,
      topics: TOPICS,
      queue: RETURNS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  /** Handles one delivery in its transaction. @throws {OutboxParkError} when it is malformed. */
  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const heard = heardOf(delivery);
    if (heard === null) throw new OutboxParkError(`the ${delivery.topic} delivery is malformed`);
    const { end, parcel } = heard;
    if (end === null) return;
    let kind: OpenFailure['kind'] = end === 'returned' ? 'undelivered' : 'unknown';
    const isExchange = (): void => {
      kind = 'exchange';
    };
    // First: an exchange's original is locked before the exchange itself.
    await this.counted(
      scope,
      parcel,
      () => kind,
      () => this.returns.openExchange(scope, parcel, isExchange),
    );
    if (end !== 'returned') return;
    await this.counted(
      scope,
      parcel,
      () => 'undelivered',
      () => this.returns.openUndelivered(scope, parcel),
    );
  }

  /** Counts a delivery that could not open its return; the outbox retries it. `kindOf` is asked after the failure. */
  private async counted(
    { businessId }: TenantScope,
    { codOrderId }: EndedParcel,
    kindOf: () => OpenFailure['kind'],
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (error: unknown) {
      this.signals.openFailed({ businessId, codOrderId, kind: kindOf(), ...failureOf(error) });
      throw error;
    }
  }
}
