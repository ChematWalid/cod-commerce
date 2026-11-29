import { DomainError } from '@cod/shared';
import { COD_ORDER_STATUSES, ORDER_INTAKE_ERROR_CODES } from './constants';
import type { CodOrderRow, CodOrderStatus } from './rows';

/*
 * The merchant list of COD orders (D3419, ADR 0009 §9): keyset pages over `cod_order`, newest first, ordered by
 * `(createdAt DESC, id DESC)`. The cursor is the last row's key; it carries the timestamp to the microsecond, as
 * Postgres stores it, so rows created in the same millisecond are neither skipped nor repeated.
 */

/** The columns a list row shows: what an orders table needs, never the buyer's attribution or device. */
export type CodOrderListItem = Pick<
  CodOrderRow,
  | 'id'
  | 'orderId'
  | 'orderNumber'
  | 'storeId'
  | 'status'
  | 'isSpam'
  | 'assigneeId'
  | 'wilayaCode'
  | 'communeOns'
  | 'deliveryType'
  | 'phoneE164'
  | 'customerName'
  | 'itemCount'
  | 'total'
  | 'discountTotal'
  | 'hasDiscount'
  | 'source'
  | 'channel'
  | 'signals'
  | 'createdAt'
  | 'statusSince'
>;

/** The keyset position of a row: its `createdAt` as UTC ISO text with microseconds, and its id. */
export interface CodOrderCursor {
  readonly at: string;
  readonly id: string;
}

/** A row and its keyset position, as the list port answers it. */
export interface CodOrderListEntry {
  readonly item: CodOrderListItem;
  readonly cursor: CodOrderCursor;
}

/** Which rows the caller may see (D3419): every row of the business, or only the rows assigned to the caller. */
export type CodOrderVisibility =
  { readonly kind: 'all' } | { readonly kind: 'assigned'; readonly administratorId: string };

/** A validated page request, as the list port runs it. */
export interface CodOrderListQuery {
  readonly businessId: string;
  /** The stores whose rows may appear; never empty. */
  readonly storeIds: readonly string[];
  readonly status?: CodOrderStatus;
  /** Only rows assigned to this administrator. */
  readonly assigneeId?: string;
  /** Only rows after this position. */
  readonly after?: CodOrderCursor;
  readonly limit: number;
}

/** The cursor is not one this list issued; answered as a validation error. */
export class CodOrderCursorInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.COD_ORDER_CURSOR_INVALID;
  constructor() {
    super('The order list cursor is invalid');
  }
}

/** A filter value the list does not know, such as an unknown status; answered as a validation error. */
export class CodOrderFilterInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.COD_ORDER_FILTER_INVALID;
  constructor() {
    super('The order list filter is invalid');
  }
}

/** The store is not one the caller can reach (foreign, unknown or archived); answered like other tenant misses. */
export class CodOrderStoreRefusedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.COD_ORDER_STORE_REFUSED;
  constructor() {
    super('The store is not reachable');
  }
}

/** UTC ISO text with exactly six fraction digits, as the list adapter writes a row's `createdAt`. */
const CURSOR_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
/** A positive Postgres `bigint` in decimal. */
const CURSOR_ID = /^[1-9]\d{0,18}$/;
const BIGINT_MAX = 9_223_372_036_854_775_807n;
const CURSOR_PARTS = 2;

const isCursorAt = (value: unknown): value is string =>
  typeof value === 'string' && CURSOR_AT.test(value) && !Number.isNaN(Date.parse(value));

const isCursorId = (value: unknown): value is string =>
  typeof value === 'string' && CURSOR_ID.test(value) && BigInt(value) <= BIGINT_MAX;

/** The opaque text of a position: base64url of the JSON pair `[at, id]`. */
export function encodeCodOrderCursor(cursor: CodOrderCursor): string {
  return Buffer.from(JSON.stringify([cursor.at, cursor.id]), 'utf8').toString('base64url');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Any text that is not JSON is a cursor this list never issued.
    throw new CodOrderCursorInvalidError();
  }
}

/**
 * The position an opaque cursor names.
 *
 * @throws {@link CodOrderCursorInvalidError} when the text is not a cursor this list issued
 */
export function decodeCodOrderCursor(text: string): CodOrderCursor {
  const pair = parseJson(Buffer.from(text, 'base64url').toString('utf8'));
  if (!Array.isArray(pair) || pair.length !== CURSOR_PARTS) throw new CodOrderCursorInvalidError();
  const [at, id] = pair as unknown[];
  if (!isCursorAt(at) || !isCursorId(id)) throw new CodOrderCursorInvalidError();
  return { at, id };
}

/**
 * The status a filter names.
 *
 * @throws {@link CodOrderFilterInvalidError} when it is not a `cod_order` status
 */
export function codOrderStatusOf(value: string): CodOrderStatus {
  const status = COD_ORDER_STATUSES.find((known) => known === value);
  if (status === undefined) throw new CodOrderFilterInvalidError();
  return status;
}
