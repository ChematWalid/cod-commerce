import {
  ACCEPTANCE_ERROR_CODES as A,
  ACCEPTANCE_BLOCKS,
  type AcceptanceBlockCode,
  acceptanceBlockCodeOf,
  type ContradictedReturn,
  DomainError,
  EXCHANGE_REASONS,
  type ExchangeErrorCode,
  exchangeErrorCodeOf,
  findWrappedError,
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  ORDER_PLACEMENT_CODES,
  RETURN_ERROR_CODES,
} from '@cod/shared';
import { STORE_HAS_OPEN_RETURNS_CODE } from './constants';

type Code =
  | (typeof RETURN_ERROR_CODES)[keyof typeof RETURN_ERROR_CODES]
  | (typeof A)[keyof typeof A]
  | ExchangeErrorCode
  | AcceptanceBlockCode
  | typeof ORDER_PLACEMENT_CODES.TOTAL_CHANGED
  | typeof ORDER_PLACEMENT_CODES.KEY_REQUIRED;

/** A returns request refused; another business's or store's order or return is `not-found` (ADR 0002). */
export class ReturnRefusalError extends DomainError {
  constructor(readonly code: Code) {
    super(code);
  }
}

/** Processed returns say otherwise than the member; the request must name them to undo them (D6611). */
export class AcceptanceContradictedError extends ReturnRefusalError {
  constructor(
    readonly returns: readonly ContradictedReturn[],
    readonly mayReverse: boolean,
  ) {
    super(A.CONTRADICTED);
  }
}

export class StoreHasOpenReturnsError extends DomainError {
  readonly code = STORE_HAS_OPEN_RETURNS_CODE;

  constructor() {
    super('This store still has open returns. Process them on the returns page, then archive the store.');
  }
}

/** Every code that refuses a caller's request, order-ops' own included; any other error is a fault of the server. */
const REFUSAL_CODES: ReadonlySet<string> = new Set([
  ...Object.values(RETURN_ERROR_CODES).filter((code) => code !== RETURN_ERROR_CODES.INTERNAL),
  ...Object.values(A),
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  ...EXCHANGE_REASONS.map(exchangeErrorCodeOf),
  ...ACCEPTANCE_BLOCKS.map(acceptanceBlockCodeOf),
  ...Object.values(ORDER_PLACEMENT_CODES),
]);

/** The code `error` refuses the request with; undefined for a fault of the server. */
export const refusalCodeOf = (error: unknown): string | undefined =>
  error instanceof DomainError && REFUSAL_CODES.has(error.code) ? error.code : undefined;

/** A SQLSTATE has a digit, unlike a socket error's code (`EPIPE`). */
const SQLSTATE = /^(?=.*\d)[0-9A-Z]{5}$/;

/** What a log may say of a fault of the server: never its message, which may quote a buyer's data. */
export interface Fault {
  readonly errorClass: string;
  /** Postgres' code, when the database refused. */
  readonly sqlState?: string;
}

/** The class of `error` and the SQLSTATE it is or wraps. */
export function faultOf(error: unknown): Fault {
  const errorClass = error instanceof Error ? error.constructor.name : typeof error;
  const code = findWrappedError(error, (fields) => typeof fields.code === 'string' && SQLSTATE.test(fields.code))?.code;
  return typeof code === 'string' ? { errorClass, sqlState: code } : { errorClass };
}

/** A request or an event that did not go through: refused with a code, or a fault of the server. */
export type Failure = { readonly outcome: 'refused'; readonly code: string } | ({ readonly outcome: 'failed' } & Fault);

export function failureOf(error: unknown): Failure {
  const code = refusalCodeOf(error);
  return code === undefined ? { outcome: 'failed', ...faultOf(error) } : { outcome: 'refused', code };
}
