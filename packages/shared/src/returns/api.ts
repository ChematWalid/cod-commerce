import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { duplicateOrderRequestSchema } from '../orders/duplicate-order';
import { orderCommentRequestSchema } from '../orders/order-actions';
import { ORDER_BULK_MAX } from '../orders/order-list';
import { MAX_LINE_OFFERS_APPLIED, MAX_QUOTE_ADDONS, MAX_QUOTE_LINES } from '../pricing/constants';
import { MAX_ORDER_PACKED_PRODUCTS } from '../pricing/pack-contents';

/**
 * Where a return stands (D5300): `planned` while its exchange is not delivered, `open` while it waits to be processed,
 * `void` when its exchange did not happen, `reversed` when it was processed though its goods never came back.
 */
export const RETURN_STATES = ['planned', 'open', 'processed', 'void', 'reversed'] as const;
export type ReturnState = (typeof RETURN_STATES)[number];

/** The routes of returns and exchanges, under the Vendure server: `:id` is a return's under `/orders/returns`, else an order's. */
export const RETURN_ROUTES = {
  list: '/orders/returns',
  counts: '/orders/returns/counts',
  scan: '/orders/returns/scan',
  one: '/orders/returns/:id',
  process: '/orders/returns/process/:id',
  bulk: '/orders/returns/process',
  cancel: '/orders/returns/:id/cancel',
  arrivedFirst: '/orders/returns/:id/arrived-first',
  returnable: '/orders/:id/returnable',
  open: '/orders/:id/returns',
  exchangePrefill: '/orders/:id/exchange-prefill',
  exchangeQuote: '/orders/:id/exchange-quote',
  exchange: '/orders/:id/exchange',
  exchangeReturn: '/orders/:id/exchange/process-return',
  acceptance: '/orders/:id/acceptance',
  acceptanceQuote: '/orders/:id/acceptance-quote',
  acceptanceUndo: '/orders/:id/acceptance/undo',
} as const;

const MAX_CART_PRODUCTS = MAX_QUOTE_LINES + MAX_ORDER_PACKED_PRODUCTS;
/** The most lines and packed products an order has: each split into its paid part and one gift part per offer, and the add-ons. */
export const RETURN_ITEMS_MAX = MAX_CART_PRODUCTS * (1 + MAX_LINE_OFFERS_APPLIED) + MAX_QUOTE_ADDONS;
/** The most variants one return names, its lines of one variant added up. */
export const RETURN_PRODUCTS_MAX = MAX_CART_PRODUCTS + MAX_QUOTE_ADDONS;

const quantity = z.int().min(0);
const allDifferent = (values: readonly string[]): boolean => new Set(values).size === values.length;

/** What tells units of one order apart: the product recorded in a pack, or the line itself. */
export const returnedUnitIdOf = (units: {
  readonly itemId: string;
  readonly componentId?: string | null | undefined;
}): string => units.componentId ?? units.itemId;

/** Units of an order's lines, and of the products in its packs, each once. */
const chosenUnitsSchema = z
  .array(z.strictObject({ itemId: idSchema, componentId: idSchema.nullish(), quantity: z.int().min(1) }))
  .min(1)
  .max(RETURN_ITEMS_MAX)
  .refine((items) => allDifferent(items.map(returnedUnitIdOf)), { message: 'duplicate units' });

/** The body that opens a return of a delivered order: which of its lines come back, and how many units (D5323). */
export const openReturnBodySchema = z.strictObject({ items: chosenUnitsSchema });
export type OpenReturnBody = z.output<typeof openReturnBodySchema>;

/** The body of a return's processing: what arrived of every expected variant, and how much of that is damaged (D5302). */
export const processReturnBodySchema = z.strictObject({
  products: z
    .array(
      z.strictObject({
        productId: coreIdSchema.nullish(),
        variantId: coreIdSchema,
        totalQuantity: quantity,
        damageQuantity: quantity,
      }),
    )
    .min(1)
    .max(RETURN_PRODUCTS_MAX)
    .refine((products) => allDifferent(products.map(({ variantId }) => variantId)), { message: 'duplicate variants' }),
  /** Written as a comment of the order (D5304). */
  notes: orderCommentRequestSchema.shape.body.optional(),
  /** The stock location of the good units; without it they go back where the parcel left from. */
  locationId: idSchema.optional(),
});
export type ProcessReturnBody = z.output<typeof processReturnBodySchema>;

/** The body that prices an exchange: the new order, and which units of the first one come back (D5319). */
export const exchangeQuoteBodySchema = duplicateOrderRequestSchema.extend({ returned: chosenUnitsSchema });
export type ExchangeQuoteBody = z.output<typeof exchangeQuoteBodySchema>;

/** The body that places an exchange: the same, with the total and the credit staff were shown (R13). */
export const exchangeOrderBodySchema = exchangeQuoteBodySchema.extend({
  total: z.int().min(0),
  credit: z.int().min(0),
});
export type ExchangeOrderBody = z.output<typeof exchangeOrderBodySchema>;

/** Where every expected unit of a bulk goes (D5306). */
export const BULK_RETURN_OUTCOMES = ['restock', 'damaged'] as const;

/** The body of bulk processing: the returns' ids and one outcome for all their units. */
export const bulkProcessBodySchema = z.strictObject({
  ids: z.array(idSchema).min(1).max(ORDER_BULK_MAX).refine(allDifferent, { message: 'duplicate ids' }),
  outcome: z.enum(BULK_RETURN_OUTCOMES),
});
export type BulkProcessBody = z.output<typeof bulkProcessBodySchema>;

/** Which of the awaited units of one variant are counted first among those that arrived. */
export const ARRIVED_FIRST = ['paid', 'refused'] as const;
export type ArrivedFirst = (typeof ARRIVED_FIRST)[number];

export const arrivedFirstBodySchema = z.strictObject({ variantId: coreIdSchema, first: z.enum(ARRIVED_FIRST) });
export type ArrivedFirstBody = z.output<typeof arrivedFirstBodySchema>;

/** One return's outcome in a bulk answer, in request order; `code` says why it failed. */
export interface BulkProcessResult {
  readonly id: string;
  readonly status: 'done' | 'failed';
  readonly code?: string;
}

/**
 * The stable codes of the returns routes. A scan answers the open returns its code names; with none open,
 * `ALREADY_PROCESSED` when one was processed, `NOTHING_WAITING` when the code is an order in reach, else `NOT_FOUND`.
 */
export const RETURN_ERROR_CODES = {
  /** 422. */
  INVALID_INPUT: 'returns.invalid-input',
  /** Unknown, another business's or out of the caller's reach alike (404). */
  NOT_FOUND: 'returns.not-found',
  /** The order's goods are not back (409). */
  NOT_RETURNED: 'returns.not-returned',
  /** A scanned order with no return to process; one is opened from its page (409). */
  NOTHING_WAITING: 'returns.nothing-waiting',
  /** Somebody processed it first (409). */
  ALREADY_PROCESSED: 'returns.already-processed',
  /** More than was expected, more damaged than arrived, or not exactly the expected variants (422). */
  QUANTITY_INVALID: 'returns.quantity-invalid',
  /** Only a delivered order's goods can be sent back (409). */
  NOT_DELIVERED: 'returns.not-delivered',
  /** The order has a return planned or open; finish that one first (409). */
  IN_PROGRESS: 'returns.in-progress',
  /** More units of a line than are left, or another order's line (422). */
  UNITS_EXCEEDED: 'returns.units-exceeded',
  /** A pack was named without the product of it that comes back (422). */
  PACK_PRODUCT_REQUIRED: 'returns.pack-product-required',
  /** Only an open return that staff opened can be cancelled (409). */
  NOT_CANCELLABLE: 'returns.not-cancellable',
  /** No paid unit is awaited beside a refused one, so there is nothing to say which arrived (409). */
  NOTHING_TO_CHOOSE: 'returns.nothing-to-choose',
  /** The member may not see the store's stock locations, so may not name one (403). */
  LOCATION_FORBIDDEN: 'returns.location-forbidden',
  /** The named stock location is not one of the order's store (422). */
  LOCATION_NOT_FOUND: 'returns.location-not-found',
  /** The named stock location is closed (422). */
  LOCATION_CLOSED: 'returns.location-closed',
  /** A fault of the server on one return of a bulk; nothing of that return was written (500). */
  INTERNAL: 'returns.internal',
} as const;

/** Why an order cannot be exchanged (D5309). */
export const EXCHANGE_REASONS = [
  'not-delivered',
  'no-parcel',
  'carrier-unsupported',
  'already-exchanged',
  'in-progress',
  /** The carrier never said whether it has the parcel of an earlier exchange: it may still deliver it (R23). */
  'parcel-unconfirmed',
  'nothing-left',
] as const;
export type ExchangeReason = (typeof EXCHANGE_REASONS)[number];

/** A code that refuses an exchange (409). */
export type ExchangeErrorCode = `returns.exchange-${ExchangeReason}`;
/** The code that refuses an exchange for `reason`. */
export const exchangeErrorCodeOf = (reason: ExchangeReason): ExchangeErrorCode => `returns.exchange-${reason}`;

/** Why nothing can come back of an order now, or `ok`. */
export type ReturnableStatus = 'ok' | Extract<ExchangeReason, 'not-delivered' | 'in-progress' | 'nothing-left'>;

/** The pack some units came in; `label` is null for one deleted since. */
export interface PackOfUnits {
  readonly variantId: string;
  readonly label: string | null;
}

/** The pack of an order line: how many the line has, and what ONE of them holds. */
export interface SoldPack extends PackOfUnits {
  readonly packs: number;
  readonly contents: readonly (PackOfUnits & { readonly quantity: number })[];
}

/** One line of an order, or one product of a pack, and how many of its units can still come back. */
export interface ReturnableItem {
  readonly itemId: string;
  /** Null for a line that is no pack. */
  readonly componentId: string | null;
  readonly pack: SoldPack | null;
  readonly productId: string | null;
  readonly variantId: string;
  /** Null for a variant deleted since. */
  readonly label: string | null;
  readonly ordered: number;
  readonly left: number;
  /** The units the form starts with: every unit left when `takesAll`, else what a refused exchange was to bring back. */
  readonly suggested: number;
}

/** What `GET /orders/:id/returnable` answers. */
export interface ReturnableOrderView {
  readonly status: ReturnableStatus;
  /** True when a return takes every unit left, whatever is chosen: the order came back and has no return yet. */
  readonly takesAll: boolean;
  readonly items: readonly ReturnableItem[];
}

/** One line of an order, or one product of a pack, that staff may exchange, with the units that can still come back. */
export interface ExchangeableItem {
  readonly itemId: string;
  /** Null for a line that is no pack. */
  readonly componentId: string | null;
  readonly pack: SoldPack | null;
  readonly productId: string | null;
  readonly variantId: string;
  /** Null for a variant deleted since. */
  readonly label: string | null;
  readonly quantity: number;
  /** What one unit cost after line offers, whole DZD, rounded down where a share of a pack does not divide. */
  readonly unitPrice: number;
}

/** What an exchange would cost, beside the new order's own totals, whole DZD (D5307). */
export interface ExchangeAmounts {
  readonly credit: number;
  readonly collect: number;
  readonly owed: number;
}
