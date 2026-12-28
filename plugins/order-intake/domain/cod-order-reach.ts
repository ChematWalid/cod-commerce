import { type CodOrderListScope, CodOrderStoreRefusedError, StockWarningsRefusedError } from './cod-order-list';

/*
 * Which `cod_order` rows a merchant may list (D3419, D3446). Roles are granted per store set, so both the gate
 * (`orders.view`) and its widening (`orders.view-all`) are decided store by store, from the channels on which the
 * caller holds each permission: a permission held on the active channel never reaches another store.
 */

/** A store of the business and the Vendure channel it maps onto, the channel id as decimal text. */
export interface CodOrderStoreChannel {
  readonly storeId: string;
  readonly channelId: string;
}

/** The caller of the order list, as the API edge resolved it from the session. */
export interface CodOrderCaller {
  readonly businessId: string;
  /** The stores the caller can reach today (the tenant guard's lookup of the active business). */
  readonly reachableStoreIds: readonly string[];
  /** The channels on which the caller holds `orders.view`. */
  readonly viewChannelIds: readonly string[];
  /** The channels on which the caller holds `orders.view-all`. */
  readonly viewAllChannelIds: readonly string[];
  readonly stockWarningChannelIds?: readonly string[];
  /** The caller's Vendure administrator id, the identity `assignee_id` names (D3445); absent, no row is assigned. */
  readonly administratorId?: string;
}

/** The caller limited to the stores where they may see which orders are short on stock. @throws {@link StockWarningsRefusedError} without one, or for a named store without it. */
export function seeingStockWarnings(
  caller: CodOrderCaller,
  stores: readonly CodOrderStoreChannel[],
  storeIds: readonly string[] = [],
): CodOrderCaller {
  const viewChannelIds = caller.viewChannelIds.filter((id) => caller.stockWarningChannelIds?.includes(id) ?? false);
  const isUnseen = ({ storeId, channelId }: CodOrderStoreChannel): boolean =>
    storeIds.includes(storeId) && !viewChannelIds.includes(channelId);
  if (viewChannelIds.length === 0 || stores.some(isUnseen)) throw new StockWarningsRefusedError();
  return { ...caller, viewChannelIds };
}

/** How much of one store the caller sees: every row, only the rows assigned to them, or nothing. */
type StoreReach = 'all' | 'assigned' | 'none';

function reachOf(caller: CodOrderCaller, store: CodOrderStoreChannel): StoreReach {
  if (!caller.reachableStoreIds.includes(store.storeId)) return 'none';
  if (!caller.viewChannelIds.includes(store.channelId)) return 'none';
  return caller.viewAllChannelIds.includes(store.channelId) ? 'all' : 'assigned';
}

function storeIdsWith(caller: CodOrderCaller, stores: readonly CodOrderStoreChannel[], reach: StoreReach): string[] {
  return stores.filter((store) => reachOf(caller, store) === reach).map((store) => store.storeId);
}

/**
 * The stores a page reads: the named ones when the caller holds `orders.view` on each, else every store where they do.
 *
 * @throws {@link CodOrderStoreRefusedError} when a named store is of another business, unknown, unreachable, or one
 * where the caller lacks `orders.view`
 */
function storesInView(
  caller: CodOrderCaller,
  stores: readonly CodOrderStoreChannel[],
  storeIds: readonly string[] | undefined,
): readonly CodOrderStoreChannel[] {
  if (storeIds === undefined || storeIds.length === 0) return stores;
  const named = stores.filter((store) => storeIds.includes(store.storeId));
  const visible = new Set(named.filter((store) => reachOf(caller, store) !== 'none').map((store) => store.storeId));
  if (storeIds.some((storeId) => !visible.has(storeId))) throw new CodOrderStoreRefusedError();
  return named;
}

/**
 * The stores whose store-wide figures (the live visitor count, D3423) the caller may read: the named one, or every
 * reachable store of the business, where the caller holds `orders.view`. A figure has no assignee, so `orders.view`
 * alone is enough.
 *
 * @throws {@link CodOrderStoreRefusedError} when `storeId` names a store of another business, an unknown or
 * unreachable one, or one where the caller lacks `orders.view`
 */
export function viewableStoreIdsOf(
  caller: CodOrderCaller,
  stores: readonly CodOrderStoreChannel[],
  storeId?: string,
): string[] {
  return storesInView(caller, stores, storeId === undefined ? undefined : [storeId])
    .filter((store) => reachOf(caller, store) !== 'none')
    .map((store) => store.storeId);
}

/**
 * The scope of one page, or `undefined` when the caller sees no row at all. Named stores narrow the caller's reach:
 * each keeps its own, every row or the assigned ones only.
 *
 * @throws {@link CodOrderStoreRefusedError} when a named store is one the caller may not list
 */
export function codOrderScopeOf(
  caller: CodOrderCaller,
  stores: readonly CodOrderStoreChannel[],
  storeIds?: string | readonly string[],
): CodOrderListScope | undefined {
  const inView = storesInView(caller, stores, typeof storeIds === 'string' ? [storeIds] : storeIds);
  const allStoreIds = storeIdsWith(caller, inView, 'all');
  const assignedStoreIds = caller.administratorId === undefined ? [] : storeIdsWith(caller, inView, 'assigned');
  if (allStoreIds.length === 0 && assignedStoreIds.length === 0) return undefined;
  if (assignedStoreIds.length === 0 || caller.administratorId === undefined) return { allStoreIds };
  return { allStoreIds, assigned: { storeIds: assignedStoreIds, administratorId: caller.administratorId } };
}
