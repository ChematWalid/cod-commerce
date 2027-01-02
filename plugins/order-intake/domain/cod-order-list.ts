import { DomainError, type PayoutFilter, type SettlementState } from '@cod/shared';
import { type CodOrderListFilter, CodOrderFilterInvalidError } from './cod-order-list-filter';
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
  | 'riskLevel'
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
  | 'scheduledAt'
  | 'buyerOrdersBefore'
  | 'address'
> & {
  /** The cash the courier collects, or really collected once the parcel ended: 0 when it brought in none (D6623). */
  readonly collect: number;
  /** Where an exchange's money stands; null on an order that is no exchange. */
  readonly exchangeState: SettlementState | null;
  /** Another pending order of the same phone and variant lies within the duplicate window (D4512). */
  readonly isDuplicate: boolean;
  readonly isLost: boolean;
  /** The buyer kept only a part of the parcel; absent on any other order. */
  readonly isPartlyAccepted?: true;
  readonly customStatusId: string | null;
  /** When the order was first confirmed (P4.S1). */
  readonly confirmedAt: Date | null;
  readonly cancelReasonId: string | null;
  /** Why a flag rule marked it suspicious (D4605); empty when none did. */
  readonly riskReasons: readonly string[];
  /** Only on the tracking page: the parcel's copies on the order. */
  readonly tracking?: CodOrderTrackingFacts;
};

/** What the tracking page shows of a dispatched order. */
export type CodOrderTrackingFacts = Pick<
  CodOrderRow,
  | 'carrierAccountId'
  | 'trackingNumber'
  | 'trackingStatus'
  | 'rawTrackingStatus'
  | 'trackingStatusSince'
  | 'dispatchedAt'
  | 'lateSince'
  | 'hasCourierNotes'
  | 'labelStatusId'
  | 'deliveredAt'
> & {
  readonly payoutState?: PayoutFilter | null;
  readonly acceptanceId?: string | null;
  readonly takesAcceptance?: boolean;
};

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

/** The rows a page may show (D3446): every row of `allStoreIds`, and the caller's own rows of `assigned.storeIds`. */
export interface CodOrderListScope {
  readonly allStoreIds: readonly string[];
  readonly assigned?: { readonly storeIds: readonly string[]; readonly administratorId: string };
}

/** A validated page request, as the list port runs it. */
export interface CodOrderListQuery {
  readonly businessId: string;
  /** The rows that may appear; it names at least one store. */
  readonly scope: CodOrderListScope;
  readonly filter?: CodOrderListFilter;
  /** Only rows after this position (older); exclusive with `before`. */
  readonly after?: CodOrderCursor;
  /** Only rows before this position (newer): the rows nearest to it, still answered newest first. */
  readonly before?: CodOrderCursor;
  readonly limit: number;
}

/** Where a page sits in the whole list (D4201): its end cursors, and whether rows lie either side. */
export interface CodOrderPageInfo {
  readonly startCursor: string | null;
  readonly endCursor: string | null;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

/** One page of the filtered list. */
export interface CodOrderListPage {
  readonly items: readonly CodOrderListItem[];
  readonly pageInfo: CodOrderPageInfo;
}

/** The cursor is not one this list issued; answered as a validation error. */
export class CodOrderCursorInvalidError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.COD_ORDER_CURSOR_INVALID;
  constructor() {
    super('The order list cursor is invalid');
  }
}

/** The store is not one the caller can reach (foreign, unknown or archived); answered like other tenant misses. */
export class CodOrderStoreRefusedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.COD_ORDER_STORE_REFUSED;
  constructor() {
    super('The store is not reachable');
  }
}

export class StockWarningsRefusedError extends DomainError {
  readonly code = ORDER_INTAKE_ERROR_CODES.STOCK_WARNINGS_REFUSED;
  constructor() {
    super('The caller may not see which orders are short on stock');
  }
}

/** UTC ISO text with exactly six fraction digits, as the list adapter writes a row's `createdAt`. */
const CURSOR_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
/** A positive Postgres `bigint` in decimal. */
const CURSOR_ID = /^[1-9]\d{0,18}$/;
const BIGINT_MAX = 9_223_372_036_854_775_807n;
const CURSOR_PARTS = 2;

/** `YYYY-MM-DDTHH:mm:ss.sss`: the part of a cursor time a JS date can hold; the last three digits are microseconds. */
const CURSOR_AT_MILLIS_LENGTH = 23;
/** Postgres has no year 0 (1 BC comes before AD 1), though a JS date reads `0000` as one. */
const CURSOR_YEAR_MIN = 1;

/**
 * A time Postgres can read. `Date.parse` rolls a calendar-invalid time over (Feb 30 becomes Mar 2, hour 24 the next
 * day) instead of refusing it, so the time must print back as itself.
 */
function isCalendarTime(value: string): boolean {
  const millis = Date.parse(value);
  if (Number.isNaN(millis)) return false;
  const time = new Date(millis);
  return (
    time.getUTCFullYear() >= CURSOR_YEAR_MIN &&
    time.toISOString().slice(0, CURSOR_AT_MILLIS_LENGTH) === value.slice(0, CURSOR_AT_MILLIS_LENGTH)
  );
}

const isCursorAt = (value: unknown): value is string =>
  typeof value === 'string' && CURSOR_AT.test(value) && isCalendarTime(value);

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
