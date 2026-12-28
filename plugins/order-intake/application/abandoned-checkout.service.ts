import type { AbandonedCapture, AbandonedListItem } from '../domain/abandoned-checkout';
import {
  abandonedCaptureOf,
  abandonedPurgeCutoff,
  abandonedQuoteRequestOf,
  withSellableItems,
} from '../domain/abandoned-rules';
import { decodeCodOrderCursor, encodeCodOrderCursor } from '../domain/cod-order-list';
import { isConnectionFault } from '../domain/connection-fault';
import { type CodOrderCaller, codOrderScopeOf } from '../domain/cod-order-reach';
import {
  ABANDONED_PURGE_BATCH_SIZE,
  ABANDONED_PURGE_BUSINESS_PAGE,
  ABANDONED_PURGE_TASK_ID,
  COD_ORDER_PAGE_DEFAULT,
  COD_ORDER_PAGE_MAX,
} from '../domain/constants';
import type { IntakeScope } from '../domain/intake';
import type {
  AbandonedBusinessDirectoryPort,
  AbandonedCheckoutListPort,
  AbandonedCheckoutLogger,
  AbandonedCheckoutPurgePort,
  AbandonedCheckoutWriter,
  AbandonedStoreBucketPort,
} from '../domain/ports/abandoned-checkout-store.port';
import type { CodOrderStoreChannelsPort } from '../domain/ports/cod-order-store-channels.port';
import type { AbandonedSendOutcome, IntakeFlowMeter } from '../domain/ports/intake-flow-meter.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { PurgeCursorPort } from '../domain/ports/purge-cursor.port';
import { type PurgeOutcome, type PurgeRun, rotatingPurge } from './rotating-purge';

/** What the abandoned checkouts read and write through. */
export interface AbandonedCheckoutPorts {
  readonly writer: AbandonedCheckoutWriter;
  /** The store-channel variant check of the offers engine: which cart variants the signed store sells (#340). */
  readonly pricing: Pick<IntakePricingPort, 'quote'>;
  readonly storeBucket: AbandonedStoreBucketPort;
  readonly rows: AbandonedCheckoutListPort;
  readonly purge: AbandonedCheckoutPurgePort;
  readonly businesses: AbandonedBusinessDirectoryPort;
  readonly cursor: PurgeCursorPort;
  readonly stores: CodOrderStoreChannelsPort;
  readonly logger: AbandonedCheckoutLogger;
  readonly flow: Pick<IntakeFlowMeter, 'abandonedSent'>;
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

/** One purge run: the instant it is for, when it must stop, and the clock it reads between batches. */
export type AbandonedPurgeRun = PurgeRun;

/** What a purge run did: rows deleted, and 1 when the deadline stopped it before the end. */
export type AbandonedPurgeOutcome = PurgeOutcome;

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
   * spent a token of the store-wide bucket (D3471). Only the items whose variant the store's own channel sells are
   * stored; a send none of whose variants it sells, or whose check fails for a reason other than Postgres being down,
   * writes nothing and is logged (#340): storing it unchecked is what #340 forbids. The answer is the same (D3466).
   *
   * @throws {@link AbandonedBodyInvalidError} when the shared contract refuses the body
   * @throws the store bucket's rate-limited error when the store is over its cap
   */
  async upsert(ctx: OperationContext, scope: IntakeScope, body: unknown, at: Date): Promise<void> {
    const capture = abandonedCaptureOf(body);
    await this.ports.storeBucket.consume(scope);
    let outcome: AbandonedSendOutcome = 'error';
    try {
      outcome = await this.store(ctx, scope, capture, at);
    } finally {
      this.ports.flow.abandonedSent(outcome);
    }
  }

  private async store(
    ctx: OperationContext,
    scope: IntakeScope,
    capture: AbandonedCapture,
    at: Date,
  ): Promise<AbandonedSendOutcome> {
    const refused = await this.refusedVariantIds(ctx, scope, capture);
    if (refused === null) return 'check_failed';
    const sellable = withSellableItems(capture, refused);
    if (sellable === null) return 'unsellable';
    await this.ports.writer.upsert(ctx, scope, sellable, at);
    return 'stored';
  }

  /** The capture's variants the store does not sell, or null when the check failed (logged); Postgres down rethrows. */
  private async refusedVariantIds(
    ctx: OperationContext,
    scope: IntakeScope,
    capture: AbandonedCapture,
  ): Promise<readonly string[] | null> {
    try {
      const quote = await this.ports.pricing.quote(ctx, scope, abandonedQuoteRequestOf(capture), 'assume_new_buyer');
      return quote.lineProblems.filter(({ reason }) => reason === 'not-available').map(({ variantId }) => variantId);
    } catch (error: unknown) {
      if (isConnectionFault(error)) throw error;
      const name = error instanceof Error ? error.name : typeof error;
      this.ports.logger.warn(
        `An abandoned send for store ${scope.storeId} was dropped: its variant check failed (${name})`,
      );
      return null;
    }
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

  /**
   * Deletes every business's rows last written more than 90 days before `run.now`, batch by batch; safe to run late and
   * twice. It checks `run.deadline` before each batch and stops there with `unfinished: 1`; the next daily run starts
   * after the business this one stopped at (#357), so every business is reached in turn.
   */
  purge(ctx: OperationContext, run: AbandonedPurgeRun): Promise<AbandonedPurgeOutcome> {
    const cutoff = abandonedPurgeCutoff(run.now);
    return rotatingPurge(
      ctx,
      this.ports,
      {
        taskId: ABANDONED_PURGE_TASK_ID,
        pageSize: ABANDONED_PURGE_BUSINESS_PAGE,
        batchSize: ABANDONED_PURGE_BATCH_SIZE,
        deleteBatch: (businessId) =>
          this.ports.purge.deleteUpdatedBefore(ctx, businessId, cutoff, ABANDONED_PURGE_BATCH_SIZE),
      },
      run,
    );
  }
}
