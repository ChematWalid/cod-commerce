import {
  DomainError,
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
  RETURN_ERROR_CODES,
} from '@cod/shared';

type Code = (typeof RETURN_ERROR_CODES)[keyof typeof RETURN_ERROR_CODES];

/** A returns request refused; another business's or store's order or return is `not-found` (ADR 0002). */
export class ReturnRefusalError extends DomainError {
  constructor(readonly code: Code) {
    super(code);
  }
}

/** Every code that refuses a caller's request, order-ops' own included; any other error is a fault of the server. */
const REFUSAL_CODES: ReadonlySet<string> = new Set([
  ...Object.values(RETURN_ERROR_CODES).filter((code) => code !== RETURN_ERROR_CODES.INTERNAL),
  MOVE_CONFLICT_CODE,
  ORDER_COMMENT_LIMIT_CODE,
  ORDER_NOT_FOUND_CODE,
]);

/** The code `error` refuses the request with; undefined for a fault of the server. */
export const refusalCodeOf = (error: unknown): string | undefined =>
  error instanceof DomainError && REFUSAL_CODES.has(error.code) ? error.code : undefined;
