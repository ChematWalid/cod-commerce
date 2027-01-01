import {
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  RETURN_ERROR_CODES as C,
} from '@cod/shared';

/** A refusal of the returns page's requests: its status and the stable `code` of its body. */
export class ReturnsApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(`The returns API answered ${String(status)}`);
    this.name = 'ReturnsApiError';
  }
}

export const GENERIC_ERROR_ID = 'returns.error-generic';

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'returns.code-invalid-input',
  [C.NOT_FOUND]: 'returns.code-not-found',
  [C.NOT_RETURNED]: 'returns.code-not-returned',
  [C.NOTHING_WAITING]: 'returns.code-nothing-waiting',
  [C.ALREADY_PROCESSED]: 'returns.code-already-processed',
  [C.QUANTITY_INVALID]: 'returns.code-quantity-invalid',
  [C.NOT_DELIVERED]: 'returns.code-not-delivered',
  [C.IN_PROGRESS]: 'returns.code-in-progress',
  [C.UNITS_EXCEEDED]: 'returns.code-units-exceeded',
  [C.PACK_PRODUCT_REQUIRED]: 'returns.code-pack-product-required',
  [C.NOT_CANCELLABLE]: 'returns.code-not-cancellable',
  [C.NOTHING_TO_CHOOSE]: 'returns.code-nothing-to-choose',
  [C.LOCATION_FORBIDDEN]: 'returns.code-location-forbidden',
  [C.LOCATION_NOT_FOUND]: 'returns.code-location-not-found',
  [C.LOCATION_CLOSED]: 'returns.code-location-closed',
  [C.INTERNAL]: 'returns.code-internal',
  [MOVE_CONFLICT_CODE]: 'returns.code-move-conflict',
  [ORDER_COMMENT_LIMIT_CODE]: 'returns.code-comment-limit',
  [ORDER_NOT_FOUND_CODE]: 'returns.code-order-not-found',
};

/** The codes with a sentence of their own, for the completeness test. */
export const SHOWN_CODES: readonly string[] = Object.keys(CODE_MESSAGE_IDS);

export const codeMessageIdOf = (code: string | undefined): string =>
  (code === undefined ? undefined : CODE_MESSAGE_IDS[code]) ?? GENERIC_ERROR_ID;

/**
 * Errors told apart by name: the store-switch class is in the shell's dashboard code, which this model, free of browser
 * types, cannot import, and `TimeoutError` is what an expired `AbortSignal.timeout` throws.
 */
const NAMED_MESSAGE_IDS: Readonly<Record<string, string>> = {
  StoreSwitchedError: 'returns.error-store-switched',
  TimeoutError: 'returns.error-unknown-outcome',
};

const FORBIDDEN_STATUS = 403;
const NOT_FOUND_STATUS = 404;
const CONFLICT_STATUS = 409;

export const isForbidden = (error: unknown): boolean =>
  error instanceof ReturnsApiError && error.status === FORBIDDEN_STATUS;

/**
 * The return shown is not as it was: somebody else got there, or it is gone. A stock move that lost a race is a conflict
 * too, but it saved nothing and can be tried again, so what was typed must stay.
 */
export const isStale = (error: unknown): boolean =>
  error instanceof ReturnsApiError &&
  error.code !== MOVE_CONFLICT_CODE &&
  (error.status === CONFLICT_STATUS || error.status === NOT_FOUND_STATUS);

/** The sentence for a failed request. `fetch` itself throws a `TypeError` when the server cannot be reached. */
export function errorMessageIdOf(error: unknown): string {
  if (error instanceof TypeError) return 'returns.error-offline';
  const named = error instanceof Error ? NAMED_MESSAGE_IDS[error.name] : undefined;
  if (named !== undefined) return named;
  if (isForbidden(error)) return 'returns.error-forbidden';
  return codeMessageIdOf(error instanceof ReturnsApiError ? error.code : undefined);
}
