import { CURRENCY_CODE_PATTERN, MONEY_MAX_DZD } from '@cod/shared';
import { LAST_ORDER_STORAGE_KEY } from './constants';

/** The most characters of an order number the success page shows; numbers are short, a longer value is not ours. */
const ORDER_NUMBER_MAX = 64;
/** An order number as intake writes it (`#00000001`); anything else stored is not ours. */
const ORDER_NUMBER_FORMAT = /^#?[A-Za-z0-9-]+$/;

/**
 * What the buyer just submitted, as the success page shows it: a placed order with its number (`null` while it is
 * held, D3411) and the amount to pay, or a submit received while the database was down, its confirmation to follow
 * (D3424). Never more than that.
 */
export type LastOrder =
  | {
      readonly status: 'placed';
      readonly number: string | null;
      readonly total: number;
      readonly currency: string;
    }
  | { readonly status: 'received' };

const isOrderNumber = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && value.length <= ORDER_NUMBER_MAX && ORDER_NUMBER_FORMAT.test(value));
const isAmount = (total: unknown): total is number =>
  typeof total === 'number' && Number.isInteger(total) && total >= 0 && total <= MONEY_MAX_DZD;
const isCurrency = (currency: unknown): currency is string =>
  typeof currency === 'string' && CURRENCY_CODE_PATTERN.test(currency);

/** The stored value as a last order, re-checked field by field; anything else is no order. */
function asLastOrder(value: unknown): LastOrder | null {
  if (typeof value !== 'object' || value === null) return null;
  const { status, number, total, currency } = value as Record<string, unknown>;
  if (status === 'received') return { status };
  if (status !== 'placed' || !isOrderNumber(number) || !isAmount(total) || !isCurrency(currency)) return null;
  return { status, number, total, currency };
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
  return text === null ? null : asLastOrder(parsedJson(text));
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
