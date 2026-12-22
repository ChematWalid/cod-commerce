import { CARRIER_ACCOUNT_ERROR_CODES as C, type CarrierFieldProblemsBody } from '@cod/shared';

/** A refusal of the carriers REST API: its status, the stable `code` of its body and any refused form fields. */
export class CarriersApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly fields: CarrierFieldProblemsBody['fields'] = [],
  ) {
    super(`The carriers API answered ${String(status)}`);
    this.name = 'CarriersApiError';
  }
}

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [C.INVALID_INPUT]: 'carriers.error-invalid',
  [C.FIELDS_INVALID]: 'carriers.error-fields',
  [C.SYSTEM_UNAVAILABLE]: 'carriers.error-unavailable',
  [C.ASSIGNEE_NOT_ELIGIBLE]: 'carriers.error-assignee',
  [C.AUTH_FAILED]: 'carriers.error-auth',
  [C.NOT_FOUND]: 'carriers.error-not-found',
  [C.BUSY]: 'carriers.error-busy',
  [C.CHANGED]: 'carriers.error-changed',
};

/** The message that says what went wrong and what to do; any other failure reads as generic. */
export function errorMessageIdOf(error: unknown): string {
  if (!(error instanceof CarriersApiError)) return 'carriers.error-generic';
  const byCode = error.code === undefined ? undefined : CODE_MESSAGE_IDS[error.code];
  if (byCode !== undefined) return byCode;
  return error.status === 403 ? 'carriers.error-forbidden' : 'carriers.error-generic';
}

/** Whether the answer was a 403: the caller lacks a permission, which a retry would not change. */
export const isForbidden = (error: unknown): boolean => error instanceof CarriersApiError && error.status === 403;
