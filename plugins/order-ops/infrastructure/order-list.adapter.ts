import {
  asOperationContext,
  type CodOrderListPage,
  CodOrderCountsReader,
  CodOrderCursorInvalidError,
  CodOrderFilterInvalidError,
  type CodOrderListPageRequest,
  CodOrderQueryService,
  CodOrderStoreRefusedError,
  StockWarningsRefusedError,
  type CodOrderTabCounts,
  listCallerOf,
} from '@cod/plugin-order-intake';
import { type OrderListQuery, type TrackingListQuery, trackingFilterOf } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { ORDER_OPS_ERROR_CODES as C } from '../domain/constants';
import { OrderListRefusedError } from '../domain/errors';
import type { OrderListPort } from '../domain/ports/order-list.port';
import type { ListReach } from '../domain/ports/order-ops-meter.port';
import { administratorIdOf } from './settings-activity.adapter';

/** Who a list page is read as: the session's reach, or the export worker's (D3446). */
export type ListCaller = CodOrderListPageRequest['caller'];

/** Intake's list refusal as order-ops answers it; anything else passes unchanged. */
function refusalOf(error: unknown): unknown {
  if (error instanceof CodOrderStoreRefusedError) return new OrderListRefusedError(C.LIST_STORE_REFUSED);
  if (error instanceof StockWarningsRefusedError) return new OrderListRefusedError(C.LIST_STOCK_REFUSED);
  if (error instanceof CodOrderCursorInvalidError) return new OrderListRefusedError(C.LIST_CURSOR_INVALID);
  if (error instanceof CodOrderFilterInvalidError) return new OrderListRefusedError(C.LIST_FILTER_INVALID);
  return error;
}

async function translated<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error: unknown) {
    throw refusalOf(error);
  }
}

/**
 * {@link OrderListPort} over intake's keyset list and tab counts (D4200): `cod_order` only, never Vendure's orders.
 * The caller is the session's reach (`listCallerOf`, D3446) and its administrator, whose assigned rows it sees on the
 * stores where it lacks `orders.view-all` and who `assignee=me` names.
 */
@Injectable()
export class OrderListAdapter implements OrderListPort<RequestContext> {
  constructor(
    private readonly orders: CodOrderQueryService,
    private readonly tabs: CodOrderCountsReader,
    private readonly administrators: AdministratorService,
  ) {}

  /** One page; `caller` stands in for the session's reach when given (the export worker's, which has no session). */
  async page(
    ctx: RequestContext,
    query: OrderListQuery,
    caller?: ListCaller,
    tracking?: TrackingListQuery,
  ): Promise<CodOrderListPage> {
    caller ??= await this.callerOf(ctx);
    const filter = tracking && trackingFilterOf(tracking, query.q);
    const request = { caller, query, tracking: filter, now: new Date() };
    return translated(this.orders.page(asOperationContext(ctx), request));
  }

  async counts(ctx: RequestContext, query: OrderListQuery): Promise<CodOrderTabCounts> {
    const caller = await this.callerOf(ctx);
    return translated(this.tabs.counts(asOperationContext(ctx), { caller, query }));
  }

  reachOf(ctx: RequestContext): ListReach {
    return listCallerOf(ctx).viewAllChannelIds.length > 0 ? 'all' : 'assigned';
  }

  /** How many rows the query finds within the caller's reach, counted no further than `cap` (an export's size). */
  async countUpTo(ctx: RequestContext, query: OrderListQuery, cap: number, tracking?: TrackingListQuery) {
    const caller = await this.callerOf(ctx);
    const filter = tracking && trackingFilterOf(tracking, query.q);
    const request = { caller, query, tracking: filter, now: new Date() };
    return translated(this.orders.countUpTo(asOperationContext(ctx), request, cap));
  }

  private async callerOf(ctx: RequestContext): Promise<ListCaller> {
    const administratorId = await administratorIdOf(this.administrators, ctx);
    return { ...listCallerOf(ctx), administratorId: administratorId === null ? undefined : String(administratorId) };
  }
}
