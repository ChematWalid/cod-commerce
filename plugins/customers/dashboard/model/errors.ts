import { CUSTOMERS_ERROR_CODES, CANCEL_REFUSAL_CODES } from '@cod/shared';

/** A refusal of the customers REST API: its status and the stable `code` of its body. */
export class CustomersApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(`The customers API answered ${String(status)}`);
    this.name = 'CustomersApiError';
  }
}

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [CUSTOMERS_ERROR_CODES.NOT_FOUND]: 'customers.error-not-found',
  [CUSTOMERS_ERROR_CODES.FORBIDDEN]: 'customers.error-forbidden',
  [CUSTOMERS_ERROR_CODES.INVALID_INPUT]: 'customers.error-invalid',
  [CUSTOMERS_ERROR_CODES.PHONE_SEARCH_FORBIDDEN]: 'customers.error-phone-search',
  [CUSTOMERS_ERROR_CODES.STANDING_FORBIDDEN]: 'customers.error-standing',
  // The block's cancel policy refusals keep order-ops' codes (issue 619).
  [CANCEL_REFUSAL_CODES.CANCEL_REASON_REQUIRED]: 'customers.error-cancel-reason',
  [CANCEL_REFUSAL_CODES.CANCEL_REASON_UNKNOWN]: 'customers.error-cancel-reason',
  [CANCEL_REFUSAL_CODES.CANCEL_REASON_ARCHIVED]: 'customers.error-cancel-reason',
  [CANCEL_REFUSAL_CODES.CANCEL_NOTE_REQUIRED]: 'customers.error-cancel-note',
};

/** The message that says what went wrong; any other failure reads as generic. */
export function errorMessageIdOf(error: unknown): string {
  if (!(error instanceof CustomersApiError)) return 'customers.error-generic';
  const byCode = error.code === undefined ? undefined : CODE_MESSAGE_IDS[error.code];
  if (byCode !== undefined) return byCode;
  return error.status === 403 ? 'customers.error-forbidden' : 'customers.error-generic';
}
