import { type CodOrderCaller, viewableStoreIdsOf } from '../domain/cod-order-reach';
import type { IntakeScope } from '../domain/intake';
import type { CodOrderStoreChannelsPort } from '../domain/ports/cod-order-store-channels.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { LiveCounterPort, VisitorBucketsPort, VisitorBufferPort } from '../domain/ports/visitor.port';
import { type VisitorKind, visitorHitOf } from '../domain/visitor';

/** What visitor tracking and the live count read and write through. */
export interface VisitorPorts {
  readonly buckets: VisitorBucketsPort;
  readonly buffer: VisitorBufferPort;
  readonly live: LiveCounterPort;
  readonly stores: CodOrderStoreChannelsPort;
}

/** The live visitor count of the stores a merchant asked for (D3423). */
export interface LiveSnapshot {
  readonly visitors: number;
}

/**
 * Visitor tracking and the live visitor count (D3417, D3423): the storefront's page views and beacons go to the Valkey
 * buffer, never to the database on the buyer's request; the merchant's count reads the live sets of the stores the
 * caller may see, and only after the store was checked against the caller's business.
 */
export class VisitorService {
  constructor(private readonly ports: VisitorPorts) {}

  /**
   * Records a page view or a beacon of the signed store once the body passed the contract and spent its device's and
   * store's tokens.
   *
   * @throws {@link VisitorBodyInvalidError} when the shared contract refuses the body
   * @throws the buckets' rate-limited error when the device or the store is over its limit
   */
  async record(kind: VisitorKind, scope: IntakeScope, body: unknown, at: Date): Promise<void> {
    const hit = visitorHitOf(kind, scope, body, at);
    await this.ports.buckets.consume(kind, scope, hit.deviceId);
    await this.ports.buffer.record(hit);
  }

  /**
   * The devices live within the last minute on the named store, or on every store where the caller holds
   * `orders.view`. The store is resolved against the caller's business before any Valkey read: Valkey keys carry no
   * tenant check of their own.
   *
   * @throws {@link CodOrderStoreRefusedError} when `storeId` is not a store the caller may read
   */
  async liveSnapshot(
    ctx: OperationContext,
    caller: CodOrderCaller,
    storeId: string | undefined,
    now: Date,
  ): Promise<LiveSnapshot> {
    const stores = await this.ports.stores.storeChannelsOf(ctx, caller.businessId);
    const storeIds = viewableStoreIdsOf(caller, stores, storeId);
    const counts = await Promise.all(storeIds.map((id) => this.ports.live.count(id, now)));
    return { visitors: counts.reduce((sum, count) => sum + count, 0) };
  }
}
