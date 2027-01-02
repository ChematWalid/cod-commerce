import {
  fillOrderCostsBodySchema,
  type FillOrderCostsBody,
  INVENTORY_ERROR_CODES,
  type MissingCostView,
  type MissingPackagingCostView,
  MONEY_MAX_DZD,
  readUrlState,
  urlDay,
  urlParamsOf,
  type UrlReaders,
  type Words,
} from '@cod/shared';
import { InventoryApiError } from './errors';
import { typedNumberOf } from './numbers';
import { anId, anyText, type PagePosition } from './url-state';

export interface BuyPricesSearch extends PagePosition {
  readonly from?: string;
  readonly to?: string;
  readonly store?: string;
}

const READERS: UrlReaders<BuyPricesSearch> = {
  from: urlDay,
  to: urlDay,
  store: anId,
  after: anyText,
  before: anyText,
};

export const parseBuyPricesSearch = (raw: Readonly<Record<string, unknown>>): BuyPricesSearch =>
  readUrlState(READERS, raw);

export const EVERYTHING: Partial<BuyPricesSearch> = { from: undefined, to: undefined, store: undefined };

export interface ReportDaysAsked {
  readonly from: string;
  readonly to: string;
}

export const daysAskedIn = ({ from, to }: BuyPricesSearch): ReportDaysAsked | undefined =>
  from === undefined || to === undefined ? undefined : { from, to };

export const buyPricesParamsOf = (search: BuyPricesSearch): Record<string, string> =>
  urlParamsOf({ ...daysAskedIn(search), storeIds: search.store, after: search.after, before: search.before });

export type UnpricedItem = (MissingCostView | MissingPackagingCostView) & { readonly id: string };

export const unpricedProductsOf = (items: readonly MissingCostView[]): readonly UnpricedItem[] =>
  items.map((item) => ({ ...item, id: `variant ${item.variantId}` }));
export const unpricedPackagingsOf = (packagings: readonly MissingPackagingCostView[]): readonly UnpricedItem[] =>
  packagings.map((packaging) => ({ ...packaging, id: `packaging ${packaging.packagingId}` }));

const shelfWordsOf = ({ lostUnits }: UnpricedItem): Words =>
  lostUnits > 0
    ? { id: 'inventory.unpriced-lost', values: { count: lostUnits } }
    : { id: 'inventory.unpriced-put-back', values: { count: Math.abs(lostUnits) } };

export const gapWordsOf = (item: UnpricedItem): readonly Words[] => [
  ...(item.orders > 0 ? [{ id: 'inventory.unpriced-orders', values: { count: item.orders } }] : []),
  ...(item.missing > item.orders ? [shelfWordsOf(item)] : []),
];

export function nextGapIdOf(item: UnpricedItem): string | undefined {
  if (item.price !== null || item.isStoreArchived) return undefined;
  if ('packagingId' in item) return 'inventory.unpriced-next-packaging';
  return item.isCounted ? 'inventory.unpriced-next-stock' : 'inventory.unpriced-next-uncounted';
}

export const firstPriceOf = ({ price }: UnpricedItem): string => (price === null ? '' : String(price));

export function fillBodyOf(typed: string, item: UnpricedItem): FillOrderCostsBody | null {
  const target = 'packagingId' in item ? { packagingId: item.packagingId } : { variantId: item.variantId };
  const parsed = fillOrderCostsBodySchema.safeParse({
    ...target,
    storeId: item.storeId,
    unitCost: typedNumberOf(typed, MONEY_MAX_DZD),
    seen: item.missing,
  });
  return parsed.success ? parsed.data : null;
}

const GONE_OR_CHANGED: ReadonlySet<string | undefined> = new Set([
  INVENTORY_ERROR_CODES.ORDER_COSTS_CHANGED,
  INVENTORY_ERROR_CODES.ORDER_COSTS_NOT_FOUND,
]);

export const itemToFill = (
  { shown, listed }: { readonly shown: UnpricedItem; readonly listed: UnpricedItem | undefined },
  lastError: unknown,
): UnpricedItem | undefined =>
  lastError instanceof InventoryApiError && GONE_OR_CHANGED.has(lastError.code) ? listed : shown;
