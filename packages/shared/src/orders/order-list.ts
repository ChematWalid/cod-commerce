import { z } from 'zod';
import { INT_COLUMN_MAX } from '../catalog/constants';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { ORDER_STATUSES } from '../statuses/order-statuses';
import { commaListOf } from '../text/comma-list';
import { ORDER_DELIVERY_TYPES } from './duplicate-order';
import { ORDER_STOCK_FILTERS } from './order-stock';
import type { CodOrderState } from './status-map';

/** The tabs of the orders list and the states each one lists; `null` lists every state (D4213). */
export const ORDER_LIST_TABS: readonly {
  readonly id: OrderListTab;
  readonly states: readonly CodOrderState[] | null;
}[] = [
  { id: 'all', states: null },
  { id: 'to-confirm', states: ['Pending'] },
  { id: 'callbacks', states: ['Scheduled'] },
  { id: 'ready', states: ['Confirmed'] },
];

/** The ids of the {@link ORDER_LIST_TABS}. */
export const ORDER_LIST_TAB_IDS = ['all', 'to-confirm', 'callbacks', 'ready'] as const;
/** One of the {@link ORDER_LIST_TAB_IDS}. */
export type OrderListTab = (typeof ORDER_LIST_TAB_IDS)[number];

/** The ids of the date presets, shortest first. */
export const ORDER_LIST_DATE_PRESET_IDS = ['24h', '7d', '30d', '90d', '1y'] as const;
/** One of the {@link ORDER_LIST_DATE_PRESET_IDS}. */
export type OrderListDatePreset = (typeof ORDER_LIST_DATE_PRESET_IDS)[number];
/** How far back each date preset reaches, in hours. */
export const ORDER_LIST_DATE_PRESETS: Readonly<Record<OrderListDatePreset, number>> = {
  '24h': 24,
  '7d': 168,
  '30d': 720,
  '90d': 2160,
  '1y': 8760,
};

/** Rows a list page holds when the request names no `limit`. */
export const ORDER_LIST_PAGE_SIZE = 20;
/** Most rows a list page may ask for. */
export const ORDER_LIST_PAGE_MAX = 100;
/** A tab count above this reads "1000+": the count query stops here instead of scanning (ADR 0016). */
export const ORDER_COUNT_CAP = 1000;
/** Most orders one bulk status change names. */
export const ORDER_BULK_MAX = 100;
/** Most values one list filter takes (stores, statuses, wilayas). */
export const ORDER_LIST_FILTER_MAX_VALUES = 50;
/** Longest date range a list filter may span, in days. */
export const ORDER_LIST_RANGE_MAX_DAYS = 366;
/** Longest search text, promo code and cursor. */
export const ORDER_LIST_TEXT_MAX_LENGTH = 200;

const DAY_MS = 86_400_000;
const WILAYA_CODE = /^\d{1,2}$/;

const listOf = <Item extends z.ZodType>(item: Item, max = ORDER_LIST_FILTER_MAX_VALUES) => commaListOf(item, max);

/** URL text carries booleans as `true` and `false`. */
const flag = z.preprocess((value) => (value === 'true' ? true : value === 'false' ? false : value), z.boolean());
/** URL text carries numbers as digits. */
const count = (min: number, max?: number) => {
  const number = z.number().int().min(min);
  return z.preprocess(
    (value) => (typeof value === 'string' && value !== '' ? Number(value) : value),
    max ? number.max(max) : number,
  );
};
const text = z.string().trim().min(1).max(ORDER_LIST_TEXT_MAX_LENGTH);
const instant = z.iso.datetime({ offset: true });
/** `in-doubt`: nobody knows whether the carrier has a parcel of the order, or it has one the order does not follow (D6144). */
export const ORDER_PARCEL_FILTERS = ['in-doubt'] as const;
/** The API vocabulary, `abandoned` excluded: it is never an order (ADR 0009). */
const listStatus = z.enum(ORDER_STATUSES).exclude(['abandoned']);

const isWithinRange = (query: { from?: string; to?: string }): boolean => {
  if (!query.from || !query.to) return true;
  const span = Date.parse(query.to) - Date.parse(query.from);
  return span >= 0 && span <= ORDER_LIST_RANGE_MAX_DAYS * DAY_MS;
};

/**
 * The search and filter state of the orders list, read from the page URL and from `GET /orders` and the export alike
 * (D4214). Unknown keys are dropped; every field is optional so the defaults live in one place, the list service.
 */
export const orderListQuerySchema = z
  .object({
    tab: z.enum(ORDER_LIST_TAB_IDS).optional(),
    q: text.optional(),
    datePreset: z.enum(ORDER_LIST_DATE_PRESET_IDS).optional(),
    from: instant.optional(),
    to: instant.optional(),
    storeIds: listOf(idSchema).optional(),
    statuses: listOf(listStatus).optional(),
    excludedStatuses: listOf(listStatus).optional(),
    customStatusId: idSchema.optional(),
    wilayaCodes: listOf(z.string().regex(WILAYA_CODE)).optional(),
    // Vendure core ids, compared with the int columns of `cod_order_item`.
    productId: coreIdSchema.optional(),
    variantId: coreIdSchema.optional(),
    assignee: z.union([z.enum(['me', 'none']), idSchema]).optional(),
    deliveryType: z.enum(ORDER_DELIVERY_TYPES).optional(),
    duplicates: z.enum(['only', 'hide']).optional(),
    stock: z.enum(ORDER_STOCK_FILTERS).optional(),
    parcel: z.enum(ORDER_PARCEL_FILTERS).optional(),
    offerId: idSchema.optional(),
    // Compared case-normalised, like the offers' own codes (plugins/offers `normalizeCode`: trim, upper case).
    promoCode: text.transform((code) => code.toUpperCase()).optional(),
    hasDiscount: flag.optional(),
    itemCountMin: count(1, INT_COLUMN_MAX).optional(),
    itemCountMax: count(1, INT_COLUMN_MAX).optional(),
    /** The orders a page shows, as its "This page" export names them (D4209). */
    ids: listOf(idSchema, ORDER_LIST_PAGE_MAX).optional(),
    after: text.optional(),
    before: text.optional(),
    limit: count(1, ORDER_LIST_PAGE_MAX).optional(),
  })
  .refine((query) => !(query.after && query.before), { message: 'after and before are exclusive', path: ['before'] })
  .refine((query) => !(query.datePreset && (query.from || query.to)), {
    message: 'a preset and a range are exclusive',
    path: ['datePreset'],
  })
  .refine(isWithinRange, { message: 'the range is reversed or longer than a year', path: ['to'] })
  .refine((query) => !query.itemCountMin || !query.itemCountMax || query.itemCountMin <= query.itemCountMax, {
    message: 'itemCountMin is above itemCountMax',
    path: ['itemCountMax'],
  });

/** A valid {@link orderListQuerySchema} query. */
export type OrderListQuery = z.output<typeof orderListQuerySchema>;
