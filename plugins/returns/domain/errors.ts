import { DomainError, RETURN_ERROR_CODES } from '@cod/shared';

type Code = (typeof RETURN_ERROR_CODES)[keyof typeof RETURN_ERROR_CODES];

/** A returns request refused; another business's or store's order or return is `not-found` (ADR 0002). */
export class ReturnRefusalError extends DomainError {
  constructor(readonly code: Code) {
    super(code);
  }
}
