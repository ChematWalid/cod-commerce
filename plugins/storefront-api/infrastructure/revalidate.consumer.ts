import { PLATFORM_CLOCK, type PlatformClock } from '@cod/plugin-platform-jobs';
import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import {
  collectionChangedPayloadSchema,
  DOMAIN_EVENT_NAMES,
  type QueueName,
  shopNewsPayloadSchema,
  storeChangedPayloadSchema,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { REVALIDATION_QUEUE_PORT } from '../application/tokens';
import { LIST_REVALIDATION_WINDOW_MS, REVALIDATE_CONSUMER_NAME } from '../domain/constants';
import { canonicalCoreId } from '../domain/core-id';
import type { RevalidationJob, RevalidationQueuePort } from '../domain/ports/revalidation-queue.port';
import { type RevalidationTarget, revalidationTagsOf } from '../domain/revalidation-target';
import { isNamedRowStore, isRowStore, productChangedSchema } from './outbox-payloads';

/** The pool the deliveries run on, beside the projection's. The delivery only queues the revalidation job. */
const REVALIDATE_DELIVERY_QUEUE: QueueName = 'catalog-effects';

const park = (topic: string): never => {
  throw new OutboxParkError(`the ${topic} payload is malformed`);
};

/**
 * Turns what changed on a store's shop pages (products, collections, settings, list rows, delivery prices) into a `storefront-revalidate` job with the cache
 * tags they expire (ADR 0006, Task 11). No database work and no call to the storefront happen in the delivery's
 * transaction. A malformed, cross-store or cross-business payload is parked, and so is a product or collection
 * delivery whose row names no store: a foreign store id must never expire another tenant's tags.
 */
@Injectable()
export class StorefrontRevalidateConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    @Inject(REVALIDATION_QUEUE_PORT) private readonly revalidations: RevalidationQueuePort,
    @Inject(PLATFORM_CLOCK) private readonly clock: PlatformClock,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: REVALIDATE_CONSUMER_NAME,
      topics: [
        'product.changed',
        'collection.changed',
        'store.changed',
        DOMAIN_EVENT_NAMES.StorefrontRowsChanged,
        DOMAIN_EVENT_NAMES.DeliveryPricesChanged,
      ],
      queue: REVALIDATE_DELIVERY_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  /** Queues the revalidation of one delivery; `scope` is the delivery's business. */
  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    const target = targetOf(delivery, scope);
    await this.revalidations.enqueue({
      ...(target.kind === 'lists' ? this.endOfWindow() : { key: delivery.outboxId }),
      storeId: target.storeId,
      tags: revalidationTagsOf(target),
    });
  }

  private endOfWindow(): Pick<RevalidationJob, 'key' | 'delayMs'> {
    const now = this.clock.now();
    const next = Math.floor(now / LIST_REVALIDATION_WINDOW_MS) + 1;
    return { key: `lists-${String(next)}`, delayMs: next * LIST_REVALIDATION_WINDOW_MS - now };
  }
}

/** What the delivery changed, or a park for a payload this consumer does not trust. */
function targetOf(delivery: OutboxDelivery, scope: TenantScope): RevalidationTarget {
  if (delivery.topic === 'product.changed') return productTarget(delivery);
  if (delivery.topic === 'collection.changed') return collectionTarget(delivery);
  if (delivery.topic === 'store.changed') return storeTarget(delivery, scope);
  if (delivery.topic === DOMAIN_EVENT_NAMES.StorefrontRowsChanged) return newsTarget(delivery, 'lists');
  if (delivery.topic === DOMAIN_EVENT_NAMES.DeliveryPricesChanged) return newsTarget(delivery, 'delivery');
  throw new OutboxParkError('the storefront revalidation does not follow this topic');
}

function productTarget(delivery: OutboxDelivery): RevalidationTarget {
  const parsed = productChangedSchema.safeParse(delivery.payload);
  const productId = parsed.success ? canonicalCoreId(parsed.data.productId) : undefined;
  if (!parsed.success || productId === undefined || !isNamedRowStore(delivery, parsed.data.storeId)) {
    return park(delivery.topic);
  }
  return { kind: 'product', storeId: parsed.data.storeId, productId };
}

function collectionTarget(delivery: OutboxDelivery): RevalidationTarget {
  const parsed = collectionChangedPayloadSchema.safeParse(delivery.payload);
  const collectionId = parsed.success ? canonicalCoreId(parsed.data.collectionId) : undefined;
  if (!parsed.success || collectionId === undefined || !isNamedRowStore(delivery, parsed.data.storeId)) {
    return park(delivery.topic);
  }
  return { kind: 'collection', storeId: parsed.data.storeId, collectionId };
}

function storeTarget(delivery: OutboxDelivery, scope: TenantScope): RevalidationTarget {
  const parsed = storeChangedPayloadSchema.safeParse(delivery.payload);
  const foreign = parsed.success && parsed.data.businessId !== scope.businessId;
  if (!parsed.success || foreign || !isRowStore(delivery, parsed.data.storeId)) return park(delivery.topic);
  return { kind: 'store', storeId: parsed.data.storeId };
}

function newsTarget(delivery: OutboxDelivery, kind: 'lists' | 'delivery'): RevalidationTarget {
  const parsed = shopNewsPayloadSchema.safeParse(delivery.payload);
  if (!parsed.success || !isNamedRowStore(delivery, parsed.data.storeId)) return park(delivery.topic);
  return { kind, storeId: parsed.data.storeId };
}
