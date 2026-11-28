import { CURRENCY_CODE_PATTERN, MONEY_MAX_DZD } from '@cod/shared';
import { LAST_ORDER_STORAGE_KEY } from './constants';

/** The most characters of an order id the success page shows; ids are short, a longer value is not ours. */
const ORDER_ID_MAX = 64;
const ORDER_ID_FORMAT = /^[A-Za-z0-9-]+$/;

/** The order the buyer just placed, as the success page shows it: never more than its number and amount. */
export interface LastOrder {
  readonly id: string;
  readonly total: number;
  readonly currency: string;
}

const isOrderId = (id: unknown): id is string =>
  typeof id === 'string' && id.length <= ORDER_ID_MAX && ORDER_ID_FORMAT.test(id);
const isAmount = (total: unknown): total is number =>
  typeof total === 'number' && Number.isInteger(total) && total >= 0 && total <= MONEY_MAX_DZD;
const isCurrency = (currency: unknown): currency is string =>
  typeof currency === 'string' && CURRENCY_CODE_PATTERN.test(currency);

function isLastOrder(value: unknown): value is LastOrder {
  if (typeof value !== 'object' || value === null) return false;
  const { id, total, currency } = value as Record<string, unknown>;
  return isOrderId(id) && isAmount(total) && isCurrency(currency);
}

/** The part of `Storage` the last order uses, so tests pass a fake. */
export interface LastOrderStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    // Session storage another script wrote; the page then shows the generic thank-you.
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** The stored last order, re-checked; anything else (none, unreadable, forged) is no order. */
export function lastOrderOf(text: string | null): LastOrder | null {
  if (text === null) return null;
  const parsed = parsedJson(text);
  if (!isLastOrder(parsed)) return null;
  return { id: parsed.id, total: parsed.total, currency: parsed.currency };
}

/** Keeps `order` for the success page; a browser that refuses is logged, and the page shows the generic thank-you. */
export function saveLastOrder(storage: LastOrderStorage | null, order: LastOrder): void {
  try {
    storage?.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch (error) {
    const errorClass = error instanceof Error ? error.name : typeof error;
    console.warn(JSON.stringify({ level: 'warn', event: 'storefront.checkout.last_order_unsaved', errorClass }));
  }
}

/** This tab's `sessionStorage`, or none when the browser blocks it. */
export function browserSessionStorage(): LastOrderStorage | null {
  try {
    return window.sessionStorage;
  } catch (error) {
    const errorClass = error instanceof Error ? error.name : typeof error;
    console.warn(JSON.stringify({ level: 'warn', event: 'storefront.checkout.session_unavailable', errorClass }));
    return null;
  }
}
