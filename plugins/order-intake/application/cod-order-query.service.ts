import {
  type CodOrderListItem,
  type CodOrderListQuery,
  codOrderStatusOf,
  decodeCodOrderCursor,
  encodeCodOrderCursor,
} from '../domain/cod-order-list';
import { type CodOrderCaller, codOrderScopeOf } from '../domain/cod-order-reach';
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

/** The ports the order list reads through. */
export interface CodOrderQueryPorts {
  readonly orders: CodOrderListPort;
  readonly stores: CodOrderStoreChannelsPort;
}

const EMPTY_PAGE: CodOrderPage = { items: [], nextCursor: null };

const pageSize = (first: number | undefined): number =>
  Math.min(Math.max(Math.trunc(first ?? COD_ORDER_PAGE_DEFAULT), 1), COD_ORDER_PAGE_MAX);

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
    const limit = pageSize(request.first);
    const query: CodOrderListQuery = {
      businessId: caller.businessId,
      scope,
      limit: limit + 1,
      ...(request.status === undefined ? {} : { status: codOrderStatusOf(request.status) }),
      ...(request.isDuplicate === undefined ? {} : { isDuplicate: request.isDuplicate }),
      ...(request.after === undefined ? {} : { after: decodeCodOrderCursor(request.after) }),
    };
    const entries = await this.ports.orders.list(ctx, query);
    const page = entries.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((entry) => entry.item),
      nextCursor: entries.length > limit && last !== undefined ? encodeCodOrderCursor(last.cursor) : null,
    };
  }
}
