import type { AbandonedListItem } from '../domain/abandoned-checkout';
import { abandonedCaptureOf, abandonedPurgeCutoff } from '../domain/abandoned-rules';
import { decodeCodOrderCursor, encodeCodOrderCursor } from '../domain/cod-order-list';
import { type CodOrderCaller, codOrderScopeOf } from '../domain/cod-order-reach';
import {
  ABANDONED_PURGE_BATCH_SIZE,
  ABANDONED_PURGE_BUSINESS_PAGE,
  COD_ORDER_PAGE_DEFAULT,
  COD_ORDER_PAGE_MAX,
} from '../domain/constants';
import type { IntakeScope } from '../domain/intake';
import type {
  AbandonedBusinessDirectoryPort,
  AbandonedCheckoutListPort,
  AbandonedCheckoutPurgePort,
  AbandonedCheckoutWriter,
  AbandonedStoreBucketPort,
} from '../domain/ports/abandoned-checkout-store.port';
import type { CodOrderStoreChannelsPort } from '../domain/ports/cod-order-store-channels.port';
import type { OperationContext } from '../domain/ports/operation-context.port';

/** What the abandoned checkouts read and write through. */
export interface AbandonedCheckoutPorts {
  readonly writer: AbandonedCheckoutWriter;
  readonly storeBucket: AbandonedStoreBucketPort;
  readonly rows: AbandonedCheckoutListPort;
  readonly purge: AbandonedCheckoutPurgePort;
  readonly businesses: AbandonedBusinessDirectoryPort;
  readonly stores: CodOrderStoreChannelsPort;
}

/** What a merchant asks of the abandoned list, with the caller as the API edge resolved it. */
export interface AbandonedListRequest {
  readonly caller: CodOrderCaller;
  readonly storeId?: string;
  readonly after?: string;
  readonly first?: number;
}

/** One page, and the cursor of the next when more rows follow. */
export interface AbandonedPage {
  readonly items: readonly AbandonedListItem[];
  readonly nextCursor: string | null;
}

const EMPTY_PAGE: AbandonedPage = { items: [], nextCursor: null };

const pageSize = (first: number | undefined): number =>
  Math.min(Math.max(Math.trunc(first ?? COD_ORDER_PAGE_DEFAULT), 1), COD_ORDER_PAGE_MAX);

/** The caller with no administrator id: an abandoned row is never assigned, so only `orders.view-all` stores show. */
function withoutAssignee({
  businessId,
  reachableStoreIds,
  viewChannelIds,
  viewAllChannelIds,
}: CodOrderCaller): CodOrderCaller {
  return { businessId, reachableStoreIds, viewChannelIds, viewAllChannelIds };
}

/**
 * Abandoned checkouts (D3422): the storefront's upsert, the merchant list (D3419) and the 90-day purge. The intake
 * transaction marks a row converted through its own port.
 */
export class AbandonedCheckoutService {
  constructor(private readonly ports: AbandonedCheckoutPorts) {}

  /**
   * Upserts the signed store's row for the body's device and phone (D3422), once the body passed the contract and
   * spent a token of the store-wide bucket (D3471).
   *
   * @throws {@link AbandonedBodyInvalidError} when the shared contract refuses the body
   * @throws the store bucket's rate-limited error when the store is over its cap
   */
  async upsert(ctx: OperationContext, scope: IntakeScope, body: unknown, at: Date): Promise<void> {
    const capture = abandonedCaptureOf(body);
    await this.ports.storeBucket.consume(scope);
    await this.ports.writer.upsert(ctx, scope, capture, at);
  }

  /**
   * One page of the caller's `abandoned` rows, newest first. A row carries no assignee, so a store shows only where
   * the caller holds `orders.view-all`; a named store needs `orders.view` there, as `codOrders` (D3446).
   *
   * @throws {@link CodOrderStoreRefusedError} when `storeId` is not a store the caller may list
   * @throws {@link CodOrderCursorInvalidError} when `after` is not a cursor this list issued
   */
  async list(ctx: OperationContext, request: AbandonedListRequest): Promise<AbandonedPage> {
    const caller = withoutAssignee(request.caller);
    const stores = await this.ports.stores.storeChannelsOf(ctx, caller.businessId);
    const scope = codOrderScopeOf(caller, stores, request.storeId);
    if (scope === undefined || scope.allStoreIds.length === 0) return EMPTY_PAGE;
    const limit = pageSize(request.first);
    const entries = await this.ports.rows.list(ctx, {
      businessId: caller.businessId,
      storeIds: scope.allStoreIds,
      limit: limit + 1,
      ...(request.after === undefined ? {} : { after: decodeCodOrderCursor(request.after) }),
    });
    const page = entries.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((entry) => entry.item),
      nextCursor: entries.length > limit && last !== undefined ? encodeCodOrderCursor(last.cursor) : null,
    };
  }

  /** Deletes every business's rows last written more than 90 days before `now`; safe to run late and twice. */
  async purge(ctx: OperationContext, now: Date): Promise<{ deleted: number }> {
    const cutoff = abandonedPurgeCutoff(now);
    let deleted = 0;
    let after: string | undefined;
    for (;;) {
      const businessIds = await this.ports.businesses.businessIdsAfter(ctx, after, ABANDONED_PURGE_BUSINESS_PAGE);
      for (const businessId of businessIds) deleted += await this.purgeBusiness(ctx, businessId, cutoff);
      if (businessIds.length < ABANDONED_PURGE_BUSINESS_PAGE) return { deleted };
      after = businessIds.at(-1);
    }
  }

  /** One business's expired rows, batch after batch until a batch comes back short. */
  private async purgeBusiness(ctx: OperationContext, businessId: string, cutoff: Date): Promise<number> {
    let deleted = 0;
    for (;;) {
      const batch = await this.ports.purge.deleteUpdatedBefore(ctx, businessId, cutoff, ABANDONED_PURGE_BATCH_SIZE);
      deleted += batch;
      if (batch < ABANDONED_PURGE_BATCH_SIZE) return deleted;
    }
  }
}
