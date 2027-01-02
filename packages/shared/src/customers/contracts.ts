import { z } from 'zod';
import { INT_COLUMN_MAX } from '../catalog/constants';
import { IMPORT_FORMATS } from '../catalog-import/constants';
import { idSchema } from '../ids/id-schema';
import { cancelOrderRequestSchema } from '../orders/order-actions';
import { SPAM_BLOCK_REASONS } from '../spam/contracts';
import { hasBidiControl, hasControlCharacter, hasLoneSurrogate } from '../text/control-characters';
import { isWilayaCode } from '../wilayas/wilayas';
import { CUSTOMER_STATUS_GROUP_KEYS, CUSTOMER_VIEWS } from './definitions';

/** What the list sorts by. */
export const CUSTOMER_SORTS = ['orders', 'spent', 'last_order', 'name'] as const;
/** One of {@link CUSTOMER_SORTS}. */
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];
/** Longest page the list answers, and the page it answers when none is asked. */
export const CUSTOMERS_PAGE_MAX = 100;
export const CUSTOMERS_PAGE_DEFAULT = 50;
/** Most rows one export writes (D4708); a longer result is cut and says so. */
export const CUSTOMERS_EXPORT_MAX = 10_000;
/**
 * The deepest row an offset page may start at (the export's cap): past it a list asks the database to scan and drop
 * every row before the page, so it is refused (400) until keyset paging (D4708).
 */
export const CUSTOMERS_OFFSET_MAX = CUSTOMERS_EXPORT_MAX;
/** Longest list search. */
export const CUSTOMER_SEARCH_MAX = 100;
/** The export's answer header saying the cap cut the file (D4708); absent when the file holds every match. */
export const CUSTOMERS_EXPORT_TRUNCATED_HEADER = 'x-export-truncated';
/** Longest internal note. */
export const CUSTOMER_NOTE_MAX_LENGTH = 2000;

/** A count bound: the counters are int4 columns, so a larger bound is refused (400), never sent to the database. */
const count = z.coerce.number().int().min(0).max(INT_COLUMN_MAX);

/** True when the page `page` of `limit` rows starts before {@link CUSTOMERS_OFFSET_MAX}. */
export const isWithinOffset = (page: number, limit: number): boolean => (page - 1) * limit < CUSTOMERS_OFFSET_MAX;
/** A calendar day, `YYYY-MM-DD`, read in `CUSTOMERS_TIME_ZONE` by the server (D4719). */
const day = z.iso.date();

const inOrder = (min: number | undefined, max: number | undefined): boolean =>
  min === undefined || max === undefined || min <= max;

const timeOf = (iso: string | undefined): number | undefined => (iso === undefined ? undefined : Date.parse(iso));

const filterShape = {
  view: z.enum(CUSTOMER_VIEWS).default('all'),
  storeId: idSchema.optional(),
  /** At least one order in this group. */
  status: z.enum(CUSTOMER_STATUS_GROUP_KEYS).optional(),
  ordersMin: count.optional(),
  ordersMax: count.optional(),
  returnsMin: count.optional(),
  returnsMax: count.optional(),
  spentMin: count.optional(),
  spentMax: count.optional(),
  /** The first and the last day (both whole) of the last order. */
  lastOrderFrom: day.optional(),
  lastOrderTo: day.optional(),
  wilaya: z.string().refine(isWilayaCode).optional(),
  /** A name, or a phone for a caller who may see phones. */
  search: z.string().trim().min(1).max(CUSTOMER_SEARCH_MAX).optional(),
  sort: z.enum(CUSTOMER_SORTS).default('last_order'),
  order: z.enum(['asc', 'desc']).default('desc'),
};

type FilterBounds = Partial<
  Record<'ordersMin' | 'ordersMax' | 'returnsMin' | 'returnsMax' | 'spentMin' | 'spentMax', number>
> & {
  readonly lastOrderFrom?: string;
  readonly lastOrderTo?: string;
};

const boundsInOrder = (filter: FilterBounds): boolean =>
  inOrder(filter.ordersMin, filter.ordersMax) &&
  inOrder(filter.returnsMin, filter.returnsMax) &&
  inOrder(filter.spentMin, filter.spentMax) &&
  inOrder(timeOf(filter.lastOrderFrom), timeOf(filter.lastOrderTo));

const BOUNDS_MESSAGE = { message: 'a lower bound above its upper bound' };

/**
 * `GET /customers/export` and `POST /customers/export` (the same fields in the body, so a phone search stays out of the
 * URL and the access logs): which customers, in which order, and the file format (CSV unless asked); the view's bounds
 * are merged by `customerFilterOf`.
 */
export const customerExportQuerySchema = z
  .strictObject({ ...filterShape, format: z.enum(IMPORT_FORMATS).default('csv') })
  .refine(boundsInOrder, BOUNDS_MESSAGE);

/** `GET /customers` and `POST /customers/search` (body): the export's filter and sort, and an offset page (D4708). */
export const customerListQuerySchema = z
  .strictObject({
    ...filterShape,
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(CUSTOMERS_PAGE_MAX).default(CUSTOMERS_PAGE_DEFAULT),
  })
  .refine(boundsInOrder, BOUNDS_MESSAGE)
  .refine((query) => isWithinOffset(query.page, query.limit), { message: 'a page past the deepest', path: ['page'] });

/** A parsed export query. */
export type CustomerExportQuery = z.output<typeof customerExportQuerySchema>;
/** What a list or export filters and sorts by: an export query without its file format. */
export type CustomerFilterQuery = Omit<CustomerExportQuery, 'format'>;
/** A parsed list query. */
export type CustomerListQuery = z.output<typeof customerListQuerySchema>;

const isCleanNote = (value: string): boolean =>
  !hasControlCharacter(value, { allowLineBreaks: true }) && !hasBidiControl(value) && !hasLoneSurrogate(value);

/** `PATCH /customers/:id`: the internal note; empty clears it. */
export const customerNoteBodySchema = z.strictObject({
  internalNote: z.string().trim().max(CUSTOMER_NOTE_MAX_LENGTH).refine(isCleanNote),
});

/**
 * `POST /customers/:id/block`: why, whether to cancel the orders not yet shipped (D4705), and the cancel reason and
 * note those cancels record (issue 619), which go with `alsoCancelUnshipped` only.
 */
export const customerBlockBodySchema = z
  .strictObject({
    reason: z.enum(SPAM_BLOCK_REASONS),
    alsoCancelUnshipped: z.boolean().default(false),
    ...cancelOrderRequestSchema.shape,
  })
  .refine((body) => body.alsoCancelUnshipped || (body.cancelReasonId === undefined && body.note === undefined));

/** A parsed note body. */
export type CustomerNoteBody = z.output<typeof customerNoteBodySchema>;
/** A parsed block body. */
export type CustomerBlockBody = z.output<typeof customerBlockBodySchema>;

/** The stable codes of the customers API's refusals. */
export const CUSTOMERS_ERROR_CODES = {
  INVALID_INPUT: 'customers.invalid-input',
  FORBIDDEN: 'customers.forbidden',
  NOT_FOUND: 'customers.not-found',
  PHONE_SEARCH_FORBIDDEN: 'customers.phone-search-forbidden',
  PHONE_SEARCH_IN_QUERY: 'customers.phone-search-in-query',
  STANDING_FORBIDDEN: 'customers.standing-forbidden',
} as const;

/**
 * A row of the customers list; `phone` is masked unless the caller may see phones (D4703). The contact is null on a
 * row only a ban made, before any order.
 */
export interface CustomerListItemView {
  readonly id: string;
  readonly name: string | null;
  readonly phone: string;
  readonly wilayaCode: string | null;
  readonly communeOns: number | null;
  readonly ordersCount: number;
  readonly deliveredCount: number;
  readonly returnedCount: number;
  /** In whole DZD, the cash really collected (D6301). */
  readonly spent: number;
  readonly lastOrderAt: string | null;
  /** Absent for a caller who may not learn ban standings (D4718). */
  readonly isBanned?: boolean;
}

/** `GET /customers`: one offset page and how many customers match. */
export interface CustomerListPage {
  readonly items: readonly CustomerListItemView[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  /** Whether the caller may learn ban standings, the Blocked tab included (D4718). */
  readonly standingVisible: boolean;
}

/** What a block answers (D4705): whether this call made the ban, and how the unshipped orders fared. */
export interface CustomerBlockView {
  readonly created: boolean;
  readonly cancelled: number;
  readonly skipped: number;
  readonly failed: number;
  /** Of the failed ones, those whose parcel may be at the carrier: someone has to answer for it first (D6143). */
  readonly inDoubt: number;
  /** Unshipped orders in the caller's cancel reach left untried past the inline cap; a new block cancels them (D4720). */
  readonly remaining: number;
  /** Numbers of the unshipped orders left as they are because they were made for a parcel found at the carrier. */
  readonly madeForParcels: readonly string[];
}
