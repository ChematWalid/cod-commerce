import {
  apiStatusOf,
  DomainError,
  ORDER_LIST_DATE_PRESETS,
  ORDER_LIST_TABS,
  type OrderListQuery,
  type OrderStatus,
} from '@cod/shared';
import { COD_ORDER_STATUSES, ORDER_INTAKE_ERROR_CODES } from './constants';
import { type CodOrderSearch, orderSearchOf } from './cod-order-search';
import type { CodOrderStatus } from './rows';

/*
 * The filters of the merchant order list (D4213, D4214), in `cod_order`'s own spelling. Fields combine with AND,
 * the values of one field with OR; the search (`q`) is one more field.
 */

/** A filter value the list does not know, such as an unknown status; answered as a validation error. */
export class CodOrderFilterInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.COD_ORDER_FILTER_INVALID;
  constructor() {
    super('The order list filter is invalid');
  }
}

/** What a page keeps beyond its scope; an absent field does not filter. */
export interface CodOrderListFilter {
  /** Only these states; an empty list matches nothing. */
  readonly statuses?: readonly CodOrderStatus[];
  readonly excludedStatuses?: readonly CodOrderStatus[];
  /** Created at or after this instant. */
  readonly createdFrom?: Date;
  /** Created strictly before this instant. */
  readonly createdBefore?: Date;
  readonly customStatusId?: string;
  /** Two-digit wilaya codes. */
  readonly wilayaCodes?: readonly string[];
  /** An order with at least one line of this product, or of this variant. */
  readonly productId?: string;
  readonly variantId?: string;
  /** The assignee's administrator id; `null` keeps the unassigned orders. */
  readonly assigneeId?: string | null;
  readonly deliveryType?: string;
  /** Only duplicates (true) or only the others (false), as the D4512 query reads them. */
  readonly isDuplicate?: boolean;
  /** Only the open orders of these stores that are short on stock; set by the list itself, from what the caller may see. */
  readonly shortInStores?: readonly string[];
  /** Only orders with a parcel in doubt, or one the carrier has and the order does not follow (D6144). */
  readonly hasParcelInDoubt?: boolean;
  readonly offerId?: string;
  /** A promo code as the offers store it: trimmed and upper-cased. */
  readonly promoCode?: string;
  readonly hasDiscount?: boolean;
  readonly itemCountMin?: number;
  readonly itemCountMax?: number;
  /** Only these orders (`cod_order.id`), as a page export names them; an empty list matches nothing. */
  readonly ids?: readonly string[];
  readonly search?: CodOrderSearch;
  /** Set by the tracking page (P5.S2): only dispatched orders, newest dispatch first. */
  readonly tracking?: CodOrderTrackingFilter;
}

/** What the tracking page keeps of the dispatched orders. */
export interface CodOrderTrackingFilter {
  /** Each list narrows on its own: a tab and picked statuses both hold. */
  readonly statusSets: readonly (readonly string[])[];
  readonly late?: boolean;
  readonly payout?: 'awaiting' | 'paid' | 'withdrawn';
  readonly carrierAccountIds?: readonly string[];
  readonly dispatchedFrom?: Date;
  readonly dispatchedBefore?: Date;
  /** The search text as typed: a tracking number matches it exactly, whatever else it looks like. */
  readonly number?: string;
}

/** Who reads the list and when, for the filters relative to them (`assignee=me`, date presets). */
export interface CodOrderListFilterContext {
  readonly now: Date;
  readonly administratorId?: string;
}

const HOUR_MS = 3_600_000;
const WILAYA_CODE_LENGTH = 2;

/** Every state an API status covers: `dispatched` and `delivered` include their partial states (ADR 0009 §2). */
const statesOf = (statuses: readonly OrderStatus[]): CodOrderStatus[] =>
  COD_ORDER_STATUSES.filter((state) => statuses.includes(apiStatusOf(state)));

/** The tab's states and the named statuses, both kept (AND); `undefined` when neither narrows. */
function statusesOf(query: OrderListQuery): CodOrderStatus[] | undefined {
  const tabStates = ORDER_LIST_TABS.find((tab) => tab.id === query.tab)?.states ?? null;
  const named = query.statuses === undefined ? undefined : statesOf(query.statuses);
  if (tabStates === null) return named;
  return named === undefined ? [...tabStates] : named.filter((state) => tabStates.includes(state));
}

function assigneeOf(query: OrderListQuery, context: CodOrderListFilterContext): string | null | undefined {
  if (query.assignee === 'none') return null;
  if (query.assignee !== 'me') return query.assignee;
  if (context.administratorId === undefined) throw new CodOrderFilterInvalidError();
  return context.administratorId;
}

function createdFromOf(query: OrderListQuery, now: Date): Date | undefined {
  if (query.datePreset !== undefined)
    return new Date(now.getTime() - ORDER_LIST_DATE_PRESETS[query.datePreset] * HOUR_MS);
  return query.from === undefined ? undefined : new Date(query.from);
}

const duplicatesOf = (query: OrderListQuery): boolean | undefined =>
  query.duplicates === undefined ? undefined : query.duplicates === 'only';

/**
 * The filter a parsed list query names, in `cod_order`'s spelling: API statuses become states, a date preset reaches
 * back from `context.now`, `assignee=me` becomes the caller's administrator id.
 *
 * @throws {@link CodOrderFilterInvalidError} for `assignee=me` without an administrator behind the caller
 */
export function listFilterOf(query: OrderListQuery, context: CodOrderListFilterContext): CodOrderListFilter {
  return {
    statuses: statusesOf(query),
    excludedStatuses: query.excludedStatuses === undefined ? undefined : statesOf(query.excludedStatuses),
    createdFrom: createdFromOf(query, context.now),
    createdBefore: query.to === undefined ? undefined : new Date(query.to),
    customStatusId: query.customStatusId,
    wilayaCodes: query.wilayaCodes?.map((code) => code.padStart(WILAYA_CODE_LENGTH, '0')),
    productId: query.productId,
    variantId: query.variantId,
    assigneeId: assigneeOf(query, context),
    deliveryType: query.deliveryType,
    isDuplicate: duplicatesOf(query),
    hasParcelInDoubt: query.parcel === 'in-doubt' ? true : undefined,
    offerId: query.offerId,
    promoCode: query.promoCode?.trim().toUpperCase(),
    hasDiscount: query.hasDiscount,
    itemCountMin: query.itemCountMin,
    itemCountMax: query.itemCountMax,
    ids: query.ids,
    search: query.q === undefined ? undefined : orderSearchOf(query.q),
  };
}
