import {
  BUSINESS_TIME_ZONE,
  dayRangeIn,
  ORDER_LIST_PAGE_SIZE,
  orderListQuerySchema,
  RETURN_ERROR_CODES as C,
  returnScanQuerySchema,
  returnsListQuerySchema,
} from '@cod/shared';
import { RETURN_VIEW_STATES } from '../domain/constants';
import { ReturnRefusalError } from '../domain/errors';
import type { ReturnsSearch, ReturnsWindow } from '../domain/ports/returns-reads.port';

/** Wilaya codes are stored in two digits, as the orders list reads them. */
const WILAYA_CODE_LENGTH = 2;

/** Zod's issues are dropped, since a search may hold a phone or a name. */
const refused = () => new ReturnRefusalError(C.INVALID_INPUT);

/**
 * The page's query read twice: the order filters as `GET /orders` reads them (only those the returns page has), then
 * its own.
 *
 * @throws {ReturnRefusalError} `INVALID_INPUT`.
 */
export function listQueryOf(query: unknown): { search: ReturnsSearch; window: ReturnsWindow } {
  const orders = orderListQuerySchema.safeParse(query ?? {});
  const own = returnsListQuerySchema.safeParse(query ?? {});
  if (!orders.success || !own.success) throw refused();
  const { q, storeIds, wilayaCodes, productId, limit = ORDER_LIST_PAGE_SIZE, after, before } = orders.data;
  const { view = 'all', sort = 'newest', openedFrom, openedTo } = own.data;
  const days = dayRangeIn(openedFrom, openedTo, BUSINESS_TIME_ZONE);
  const search: ReturnsSearch = {
    states: RETURN_VIEW_STATES[view],
    sort,
    q,
    storeIds,
    wilayaCodes: wilayaCodes?.map((code) => code.padStart(WILAYA_CODE_LENGTH, '0')),
    productId,
    openedFrom: days.from,
    openedBefore: days.before,
  };
  return { search, window: { limit, after, before } };
}

/** The scanned code, trimmed. @throws {ReturnRefusalError} `INVALID_INPUT` without one. */
export function scanCodeOf(query: unknown): string {
  const parsed = returnScanQuerySchema.safeParse(query ?? {});
  if (!parsed.success) throw refused();
  return parsed.data.code;
}
