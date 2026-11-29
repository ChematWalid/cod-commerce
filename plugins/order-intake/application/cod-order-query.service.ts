import {
  type CodOrderListItem,
  type CodOrderListQuery,
  type CodOrderVisibility,
  CodOrderStoreRefusedError,
  codOrderStatusOf,
  decodeCodOrderCursor,
  encodeCodOrderCursor,
} from '../domain/cod-order-list';
import { COD_ORDER_PAGE_DEFAULT, COD_ORDER_PAGE_MAX } from '../domain/constants';
import type { CodOrderListPort } from '../domain/ports/cod-order-list.port';
import type { OperationContext } from '../domain/ports/operation-context.port';

/** What a merchant asks of the order list, with the caller's tenant as the guard resolved it. */
export interface CodOrderListRequest {
  readonly businessId: string;
  /** The stores the caller can reach today (the tenant guard's lookup of the active business). */
  readonly reachableStoreIds: readonly string[];
  readonly visibility: CodOrderVisibility;
  readonly storeId?: string;
  readonly status?: string;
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
}

const pageSize = (first: number | undefined): number =>
  Math.min(Math.max(Math.trunc(first ?? COD_ORDER_PAGE_DEFAULT), 1), COD_ORDER_PAGE_MAX);

/**
 * The stores a page may show: the named store when the caller can reach it, else every reachable store.
 *
 * @throws {@link CodOrderStoreRefusedError} for a store of another business, an unknown or an unreachable one
 */
function storesOf({ storeId, reachableStoreIds }: CodOrderListRequest): readonly string[] {
  if (storeId === undefined) return reachableStoreIds;
  if (!reachableStoreIds.includes(storeId)) throw new CodOrderStoreRefusedError();
  return [storeId];
}

/** The merchant's COD order list over the `cod_order` read model (D3419): keyset pages, newest first. */
export class CodOrderQueryService {
  constructor(private readonly ports: CodOrderQueryPorts) {}

  /**
   * One page of the caller's orders. Without `orders.view-all` only the rows assigned to the caller show.
   *
   * @throws {@link CodOrderStoreRefusedError} when `storeId` is not a store the caller can reach
   * @throws {@link CodOrderCursorInvalidError} when `after` is not a cursor this list issued
   * @throws {@link CodOrderFilterInvalidError} when `status` is not a `cod_order` status
   */
  async list(ctx: OperationContext, request: CodOrderListRequest): Promise<CodOrderPage> {
    const storeIds = storesOf(request);
    if (storeIds.length === 0) return { items: [], nextCursor: null };
    const limit = pageSize(request.first);
    const { visibility } = request;
    const query: CodOrderListQuery = {
      businessId: request.businessId,
      storeIds,
      limit: limit + 1,
      ...(request.status === undefined ? {} : { status: codOrderStatusOf(request.status) }),
      ...(request.after === undefined ? {} : { after: decodeCodOrderCursor(request.after) }),
      ...(visibility.kind === 'assigned' ? { assigneeId: visibility.administratorId } : {}),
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
