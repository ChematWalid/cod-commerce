import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { commaListOf } from '../text/comma-list';
import { hasControlCharacter } from '../text/control-characters';
import type { StockItemView } from './api';
import { STOCK_LIST_PAGE_MAX, STOCK_LIST_PAGE_SIZE, STOCK_SEARCH_MAX, STOCK_STORES_MAX } from './limits';

/** What the stock list can be narrowed to; a sold-out size with an alert level is `low` too. */
export const STOCK_STATUSES = ['low', 'out', 'at-carrier', 'damaged'] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const stockStoresSchema = commaListOf(idSchema, STOCK_STORES_MAX)
  .refine((storeIds) => storeIds.length > 0)
  .optional();

export const stockPageSizeSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(STOCK_LIST_PAGE_MAX)
  .default(STOCK_LIST_PAGE_SIZE);

interface AskedPage {
  readonly after?: unknown;
  readonly before?: unknown;
}

export const asksOneWay = ({ after, before }: AskedPage): boolean => after === undefined || before === undefined;

/** The store of a row that may also be of an archived store. */
export interface RowStoreView {
  readonly storeId: string;
  readonly storeName: string;
  readonly isStoreArchived: boolean;
}

export interface StockPageInfo {
  readonly startCursor: string | null;
  readonly endCursor: string | null;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

export const stockListQuerySchema = z
  .strictObject({
    storeIds: stockStoresSchema,
    status: z.enum(STOCK_STATUSES).optional(),
    productId: coreIdSchema.optional(),
    q: z
      .string()
      .trim()
      .min(1)
      .max(STOCK_SEARCH_MAX)
      .refine((text) => !hasControlCharacter(text))
      .optional(),
    after: coreIdSchema.optional(),
    before: coreIdSchema.optional(),
    limit: stockPageSizeSchema,
  })
  .refine(asksOneWay);
export type StockListQuery = z.output<typeof stockListQuerySchema>;

export const stockSummaryQuerySchema = z.strictObject({ storeIds: stockStoresSchema });

export interface StockPlaceView {
  readonly locationId: string;
  readonly name: string;
  readonly quantity: number;
}

/** `places` is said of a store with two open locations, to a member with `inventory.locations.view`. `isRemoved`: the option is gone from its product and still holds units. `hasOtherOptions`: its product has another one. */
export interface StockVariantView extends StockItemView {
  readonly productId: string;
  readonly places?: readonly StockPlaceView[];
  readonly name: string;
  readonly sku: string;
  readonly atCarrier: number;
  readonly isLow: boolean;
  readonly isOut: boolean;
  readonly isRemoved: boolean;
  readonly hasOtherOptions: boolean;
}

/** A product with those of its counted variants that match the query. */
export interface StockProductView {
  readonly storeId: string;
  readonly productId: string;
  readonly title: string;
  readonly variants: readonly StockVariantView[];
}

export interface StockListPage {
  readonly items: readonly StockProductView[];
  readonly pageInfo: StockPageInfo;
}

/** `value` is whole DZD as text; it and `unitsWithoutPrice` need `inventory.buy-prices` on every store counted. */
export interface StockTotalView {
  readonly units: number;
  readonly value?: string;
  readonly unitsWithoutPrice?: number;
}

/** `lowCount` and `outCount` are variants, as the list's `low` and `out` find them. */
export interface StockSummaryView {
  readonly onShelf: StockTotalView;
  readonly sellable: StockTotalView;
  readonly atCarrier: StockTotalView;
  readonly damaged: StockTotalView;
  readonly lowCount: number;
  readonly outCount: number;
}
