import { ORDER_LIST_PAGE_MAX, ORDER_LIST_PAGE_SIZE, type OrderListQuery } from '@cod/shared';
import {
  type CodOrderCursor,
  type CodOrderListEntry,
  type CodOrderListItem,
  type CodOrderListPage,
  type CodOrderListQuery,
  type CodOrderListScope,
  codOrderStatusOf,
  decodeCodOrderCursor,
  encodeCodOrderCursor,
} from '../domain/cod-order-list';
import { type CodOrderListFilter, type CodOrderTrackingFilter, listFilterOf } from '../domain/cod-order-list-filter';
import { type CodOrderCaller, codOrderScopeOf, seeingStockWarnings } from '../domain/cod-order-reach';
import { COD_ORDER_PAGE_DEFAULT, COD_ORDER_PAGE_MAX } from '../domain/constants';
import type { CodOrderListPort } from '../domain/ports/cod-order-list.port';
import type { CodOrderStoreChannelsPort } from '../domain/ports/cod-order-store-channels.port';
import type { OperationContext } from '../domain/ports/operation-context.port';

/** What a merchant asks of the order list, with the caller as the API edge resolved it. */
export interface CodOrderListRequest {
  readonly caller: CodOrderCaller;
  readonly storeId?: string;
  readonly status?: string;
  readonly isDuplicate?: boolean;
  readonly after?: string;
  readonly first?: number;
}

/** One page, and the cursor of the next when more rows follow. */
export interface CodOrderPage {
  readonly items: readonly CodOrderListItem[];
  readonly nextCursor: string | null;
}

/** A filtered list request (D4214): the parsed URL or API query, and the instant its date presets reach back from. */
export interface CodOrderListPageRequest {
  readonly caller: CodOrderCaller;
  readonly query: OrderListQuery;
  readonly now: Date;
  /** The tracking page's filters: it then lists only dispatched orders, newest dispatch first. */
  readonly tracking?: CodOrderTrackingFilter;
}

/** The ports the order list reads through. */
export interface CodOrderQueryPorts {
  readonly orders: CodOrderListPort;
  readonly stores: CodOrderStoreChannelsPort;
}

const EMPTY_PAGE: CodOrderPage = { items: [], nextCursor: null };
const EMPTY_LIST_PAGE: CodOrderListPage = {
  items: [],
  pageInfo: { startCursor: null, endCursor: null, hasNextPage: false, hasPreviousPage: false },
};

const pageSize = (first: number | undefined, fallback: number, max: number): number =>
  Math.min(Math.max(Math.trunc(first ?? fallback), 1), max);

function filterOf(
  { caller, query, now, tracking }: CodOrderListPageRequest,
  { allStoreIds, assigned }: CodOrderListScope,
): CodOrderListFilter {
  const filter = listFilterOf(query, { now, administratorId: caller.administratorId });
  return {
    ...filter,
    ...(tracking === undefined ? {} : { tracking }),
    ...(query.stock === undefined ? {} : { shortInStores: [...allStoreIds, ...(assigned?.storeIds ?? [])] }),
  };
}

const cursorOf = (text: string | undefined): CodOrderCursor | undefined =>
  text === undefined ? undefined : decodeCodOrderCursor(text);

const encoded = (entry: CodOrderListEntry | undefined): string | null =>
  entry === undefined ? null : encodeCodOrderCursor(entry.cursor);

/** The merchant's COD order list over the `cod_order` read model (D3419): keyset pages, newest first. */
export class CodOrderQueryService {
  constructor(private readonly ports: CodOrderQueryPorts) {}

  /**
   * One page of the caller's orders. Each store shows every row where the caller holds `orders.view-all`, and only
   * the rows assigned to them where they hold `orders.view` alone (D3446).
   *
   * @throws {@link CodOrderStoreRefusedError} when `storeId` is not a store the caller may list
   * @throws {@link CodOrderCursorInvalidError} when `after` is not a cursor this list issued
   * @throws {@link CodOrderFilterInvalidError} when `status` is not a `cod_order` status
   */
  async list(ctx: OperationContext, request: CodOrderListRequest): Promise<CodOrderPage> {
    const { caller } = request;
    const stores = await this.ports.stores.storeChannelsOf(ctx, caller.businessId);
    const scope = codOrderScopeOf(caller, stores, request.storeId);
    if (scope === undefined) return EMPTY_PAGE;
    const limit = pageSize(request.first, COD_ORDER_PAGE_DEFAULT, COD_ORDER_PAGE_MAX);
    const query: CodOrderListQuery = {
      businessId: caller.businessId,
      scope,
      limit: limit + 1,
      filter: {
        statuses: request.status === undefined ? undefined : [codOrderStatusOf(request.status)],
        isDuplicate: request.isDuplicate,
      },
      after: cursorOf(request.after),
    };
    const entries = await this.ports.orders.list(ctx, query);
    const page = entries.slice(0, limit);
    return {
      items: page.map((entry) => entry.item),
      nextCursor: entries.length > limit ? encoded(page.at(-1)) : null,
    };
  }

  /**
   * One page of the filtered list (D4201, D4213): `after` walks to older rows, `before` back to newer ones, both
   * answered newest first. Named stores narrow the caller's reach (D3446) and a store out of it is refused.
   *
   * @throws {@link CodOrderStoreRefusedError} when a named store is not one the caller may list
   * @throws {@link CodOrderCursorInvalidError} when `after` or `before` is not a cursor this list issued
   * @throws {@link CodOrderFilterInvalidError} for `assignee=me` without an administrator behind the caller
   */
  async page(ctx: OperationContext, request: CodOrderListPageRequest): Promise<CodOrderListPage> {
    const { caller, query } = request;
    const scope = await this.scopeOf(ctx, request);
    if (scope === undefined) return EMPTY_LIST_PAGE;
    const filter = filterOf(request, scope);
    const base: CodOrderListQuery = { businessId: caller.businessId, scope, filter, limit: 1 };
    const limit = pageSize(query.limit, ORDER_LIST_PAGE_SIZE, ORDER_LIST_PAGE_MAX);
    const after = cursorOf(query.after);
    const before = cursorOf(query.before);
    const entries = await this.ports.orders.list(ctx, { ...base, after, before, limit: limit + 1 });
    const more = entries.length > limit;
    // A `before` page comes nearest-to-the-cursor last, so its extra row is the newest one.
    const page = before === undefined ? entries.slice(0, limit) : entries.slice(-limit);
    const beyond = async (side: 'after' | 'before', from: CodOrderCursor): Promise<boolean> =>
      (await this.ports.orders.list(ctx, { ...base, [side]: from })).length > 0;
    const first = page.at(0);
    const last = page.at(-1);
    return {
      items: page.map((entry) => entry.item),
      pageInfo: {
        startCursor: encoded(first),
        endCursor: encoded(last),
        hasNextPage: before === undefined ? more : await beyond('after', last?.cursor ?? before),
        hasPreviousPage:
          before !== undefined ? more : after !== undefined && (await beyond('before', first?.cursor ?? after)),
      },
    };
  }

  /**
   * How many rows the filtered list finds within the caller's reach, counted no further than `cap` (an export's size,
   * D4209); the page cursor and limit are ignored.
   *
   * @throws {@link CodOrderStoreRefusedError} when a named store is not one the caller may list
   * @throws {@link CodOrderFilterInvalidError} for `assignee=me` without an administrator behind the caller
   */
  async countUpTo(ctx: OperationContext, request: CodOrderListPageRequest, cap: number): Promise<number> {
    const { caller } = request;
    const scope = await this.scopeOf(ctx, request);
    if (scope === undefined) return 0;
    const filter = filterOf(request, scope);
    return this.ports.orders.countUpTo(ctx, { businessId: caller.businessId, scope, filter, limit: cap });
  }

  private async scopeOf(
    ctx: OperationContext,
    { caller, query }: CodOrderListPageRequest,
  ): Promise<CodOrderListScope | undefined> {
    const stores = await this.ports.stores.storeChannelsOf(ctx, caller.businessId);
    const scope = codOrderScopeOf(caller, stores, query.storeIds);
    if (query.stock === undefined) return scope;
    return codOrderScopeOf(seeingStockWarnings(caller, stores, query.storeIds), stores, query.storeIds);
  }
}
