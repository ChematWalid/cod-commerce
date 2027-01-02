import {
  CARRIER_LIMITS,
  DISPATCH_WAIT_HOURS,
  formatDzdAmount,
  INVENTORY_ERROR_CODES as C,
  isolateLtr,
  isolateName,
  STOCK_SHEET_MAX_ROWS,
  type Words,
  type RequestFailure,
  requestFailureOf,
  separatorOf,
} from '@cod/shared';

export interface RefusalDetails {
  readonly orderNumber: string | null;
  readonly productNames: readonly string[];
  readonly prices?: { readonly from: number; readonly to: number };
}

const NO_DETAILS: RefusalDetails = { orderNumber: null, productNames: [] };

export class InventoryApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly details: RefusalDetails = NO_DETAILS,
  ) {
    super(`The inventory API answered ${String(status)}`);
    this.name = 'InventoryApiError';
  }
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

const nameOf = (product: unknown): string[] =>
  isRecord(product) && typeof product['name'] === 'string' ? [product['name']] : [];

function pricesIn(prices: unknown): Pick<RefusalDetails, 'prices'> {
  if (!isRecord(prices)) return {};
  const { from, to } = prices;
  return typeof from === 'number' && typeof to === 'number' ? { prices: { from, to } } : {};
}

export function detailsOf(body: unknown): RefusalDetails {
  if (!isRecord(body)) return NO_DETAILS;
  const { orderNumber, products, prices } = body;
  return {
    orderNumber: typeof orderNumber === 'string' ? orderNumber : null,
    productNames: Array.isArray(products) ? products.flatMap(nameOf) : [],
    ...pricesIn(prices),
  };
}

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'inventory.code-invalid-input',
  [C.ITEM_NOT_FOUND]: 'inventory.code-item-not-found',
  [C.OPTION_REMOVED]: 'inventory.code-option-removed',
  [C.OPTION_NOT_COUNTED]: 'inventory.code-option-not-counted',
  [C.OPTION_PRICES_DIFFER]: 'inventory.code-option-prices-differ',
  [C.OPTION_PRICE_MISSING]: 'inventory.code-option-price-missing',
  [C.ENTRY_NOT_FOUND]: 'inventory.code-entry-not-found',
  [C.STORE_STOCK_FORBIDDEN]: 'inventory.code-store-stock-forbidden',
  [C.EVERY_STORE_NEEDED]: 'inventory.code-every-store-needed',
  [C.PACK_NOT_COUNTED]: 'inventory.code-pack-not-counted',
  [C.NOT_ENOUGH_ON_SHELF]: 'inventory.code-not-enough-on-shelf',
  [C.NOT_ENOUGH_DAMAGED]: 'inventory.code-not-enough-damaged',
  [C.ALREADY_PAID_NOT_RECEIVED]: 'inventory.code-already-paid-not-received',
  [C.IDEMPOTENCY_KEY_REQUIRED]: 'inventory.code-form-expired',
  [C.IDEMPOTENCY_KEY_REUSED]: 'inventory.code-form-expired',
  [C.ORDER_BEING_SENT]: 'inventory.code-order-being-sent',
  [C.ORDER_WAITING]: 'inventory.code-order-waiting',
  [C.ORDER_IN_DOUBT]: 'inventory.code-order-in-doubt',
  [C.SHIPMENT_UNFINISHED]: 'inventory.code-shipment-unfinished',
  [C.COUNT_UNANSWERED]: 'inventory.code-count-unanswered',
  [C.COUNT_CHANGED]: 'inventory.code-count-changed',
  [C.TOTAL_TOO_LARGE]: 'inventory.code-total-too-large',
  [C.SHEET_NOT_FOUND]: 'inventory.code-sheet-not-found',
  [C.SHEET_UNREADABLE]: 'inventory.code-sheet-unreadable',
  [C.SHEET_TOO_LARGE]: 'inventory.code-sheet-too-large',
  [C.SHEET_TOO_LONG]: 'inventory.code-sheet-too-long',
  [C.SHEET_HEADER_MISSING]: 'inventory.code-sheet-header-missing',
  [C.SHEET_CHANGED]: 'inventory.code-sheet-changed',
  [C.SHEET_PRICE_FORBIDDEN]: 'inventory.code-sheet-price-forbidden',
  [C.SHEET_LOW_LEVEL_FORBIDDEN]: 'inventory.code-sheet-low-level-forbidden',
  [C.SHEET_LOCATION_MISSING]: 'inventory.code-sheet-location-missing',
  [C.SHEET_LOCATION_FORBIDDEN]: 'inventory.code-sheet-location-forbidden',
  [C.LOCATION_NOT_FOUND]: 'inventory.code-location-not-found',
  [C.LOCATION_CLOSED]: 'inventory.code-location-closed',
  [C.LOCATION_CANNOT_BE_DEFAULT]: 'inventory.code-location-cannot-be-default',
  [C.LOCATION_IS_DEFAULT]: 'inventory.code-location-is-default',
  [C.LOCATION_HOLDS_REST]: 'inventory.code-location-holds-rest',
  [C.LOCATION_HOLDS_STOCK]: 'inventory.code-location-holds-stock',
  [C.LOCATION_IS_SENDING]: 'inventory.code-location-is-sending',
  [C.LOCATION_AWAITS_ANSWER]: 'inventory.code-location-awaits-answer',
  [C.TOO_MANY_LOCATIONS]: 'inventory.code-too-many-locations',
  [C.PACKAGING_NOT_FOUND]: 'inventory.code-packaging-not-found',
  [C.PACKAGING_PRODUCT_NOT_FOUND]: 'inventory.code-packaging-product-not-found',
  [C.TOO_MANY_PACKAGINGS]: 'inventory.code-too-many-packagings',
  [C.MISSING_NOT_FOUND]: 'inventory.code-missing-not-found',
  [C.MISSING_CHANGED]: 'inventory.code-missing-changed',
  [C.MISSING_PARCEL_LOST]: 'inventory.code-missing-parcel-lost',
  [C.ORDER_COSTS_NOT_FOUND]: 'inventory.code-order-costs-not-found',
  [C.ORDER_COSTS_CHANGED]: 'inventory.code-order-costs-changed',
  [C.CONFLICT]: 'inventory.code-conflict',
};

export const SHOWN_CODES: readonly string[] = Object.keys(CODE_MESSAGE_IDS);

export const GENERIC_ERROR: Words = { id: 'inventory.error-generic' };

const waitWords = (
  orderNumber: string | null,
  ids: { readonly unnamed: string; readonly named: string },
  wait: NonNullable<Words['values']>,
): Words =>
  orderNumber === null
    ? { id: ids.unnamed, values: wait }
    : { id: ids.named, values: { ...wait, number: isolateLtr(orderNumber) } };

const BEING_SENT = { unnamed: 'inventory.code-order-being-sent', named: 'inventory.code-order-being-sent-named' };
const WAITING = { unnamed: 'inventory.code-order-waiting', named: 'inventory.code-order-waiting-named' };

export const beingSentWords = (orderNumber: string | null): Words =>
  waitWords(orderNumber, BEING_SENT, { minutes: CARRIER_LIMITS.dispatchGiveUpMinutes });

export const waitingWords = (orderNumber: string | null): Words =>
  waitWords(orderNumber, WAITING, { hours: DISPATCH_WAIT_HOURS });

export const inDoubtWords = (orderNumber: string | null): Words =>
  orderNumber === null
    ? { id: 'inventory.code-order-in-doubt' }
    : { id: 'inventory.code-order-in-doubt-named', values: { number: isolateLtr(orderNumber) } };

export const unconfirmedWords = (orderNumber: string | null): Words =>
  orderNumber === null
    ? { id: 'inventory.row-order-unconfirmed' }
    : { id: 'inventory.row-order-unconfirmed-named', values: { number: isolateLtr(orderNumber) } };

export const unfinishedWords = (orderNumber: string | null): Words =>
  orderNumber === null
    ? { id: 'inventory.code-shipment-unfinished' }
    : { id: 'inventory.code-shipment-unfinished-named', values: { number: isolateLtr(orderNumber) } };

const COUNT_REFUSALS: ReadonlySet<string | undefined> = new Set([C.COUNT_UNANSWERED, C.COUNT_CHANGED]);

export const isCountRefused = (error: unknown): boolean =>
  error instanceof InventoryApiError && COUNT_REFUSALS.has(error.code);

export function shelfChangedWords(error: unknown, before: number | undefined, now: number | undefined): Words | null {
  if (!(error instanceof InventoryApiError) || error.code !== C.COUNT_CHANGED) return null;
  if (before === undefined || now === undefined || before === now) return null;
  return { id: 'inventory.count-changed-from', values: { before, now } };
}

export const packWords = (names: readonly string[], separator: string): Words =>
  names.length === 0
    ? { id: 'inventory.code-pack-not-counted' }
    : { id: 'inventory.code-pack-not-counted-named', values: { products: names.map(isolateName).join(separator) } };

const awaitsAnswerWords = (orderNumber: string | null): Words =>
  orderNumber === null
    ? { id: 'inventory.code-location-awaits-answer' }
    : { id: 'inventory.code-location-awaits-answer-named', values: { number: isolateLtr(orderNumber) } };

const ORDER_WORDS: ReadonlyMap<string | undefined, (orderNumber: string | null) => Words> = new Map([
  [C.ORDER_BEING_SENT, beingSentWords],
  [C.ORDER_WAITING, waitingWords],
  [C.ORDER_IN_DOUBT, inDoubtWords],
  [C.SHIPMENT_UNFINISHED, unfinishedWords],
  [C.LOCATION_AWAITS_ANSWER, awaitsAnswerWords],
]);

const pricesWords = ({ from, to }: NonNullable<RefusalDetails['prices']>, language: string): Words => ({
  id: 'inventory.code-option-prices-differ-named',
  values: { from: formatDzdAmount(from, language), to: formatDzdAmount(to, language) },
});

function codeWordsOf({ code, details }: InventoryApiError, language: string): Words {
  const wordsOfOrder = ORDER_WORDS.get(code);
  if (wordsOfOrder !== undefined) return wordsOfOrder(details.orderNumber);
  if (code === C.PACK_NOT_COUNTED) return packWords(details.productNames, separatorOf(language));
  if (details.prices !== undefined) return pricesWords(details.prices, language);
  if (code === C.SHEET_TOO_LONG) return { id: 'inventory.code-sheet-too-long', values: { max: STOCK_SHEET_MAX_ROWS } };
  const id = code === undefined ? undefined : CODE_MESSAGE_IDS[code];
  return id === undefined ? GENERIC_ERROR : { id };
}

const FAILURE_MESSAGE_IDS: Readonly<Record<RequestFailure, string>> = {
  offline: 'inventory.error-offline',
  'no-answer': 'inventory.error-no-answer',
  'store-switched': 'inventory.error-store-switched',
  'too-many': 'inventory.error-too-many',
  forbidden: 'inventory.error-forbidden',
};

export const isForbidden = (error: unknown): boolean => requestFailureOf(error) === 'forbidden';

const isUploadRefused = (error: unknown): boolean => error instanceof Error && error.name === 'UploadRefusedError';

export function errorWordsOf(error: unknown, language: string): Words {
  const failure = requestFailureOf(error);
  const isExplained = error instanceof InventoryApiError && error.code !== undefined;
  if (failure !== undefined && !(failure === 'forbidden' && isExplained)) return { id: FAILURE_MESSAGE_IDS[failure] };
  if (isUploadRefused(error)) return { id: 'inventory.error-upload-refused' };
  return error instanceof InventoryApiError ? codeWordsOf(error, language) : GENERIC_ERROR;
}

const LOST_SHEET_CODES: ReadonlySet<string | undefined> = new Set([
  C.SHEET_NOT_FOUND,
  C.SHEET_CHANGED,
  C.SHEET_UNREADABLE,
  C.INVALID_INPUT,
]);

export const canGoOnAfter = (error: unknown): boolean =>
  !isForbidden(error) && !(error instanceof InventoryApiError && LOST_SHEET_CODES.has(error.code));

const isSheetGone = (error: unknown): boolean => error instanceof InventoryApiError && error.code === C.SHEET_NOT_FOUND;

export const sheetErrorWordsOf = (error: unknown, language: string): Words =>
  isSheetGone(error) ? { id: 'inventory.sheet-gone' } : errorWordsOf(error, language);
