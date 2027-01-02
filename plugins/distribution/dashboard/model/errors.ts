import { ERROR_CODES } from '../constants';

/** A refusal of the distribution REST API: its status and the stable `code` of its body. */
export class DistributionApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(`The distribution API answered ${String(status)}`);
    this.name = 'DistributionApiError';
  }
}

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [ERROR_CODES.SETTINGS_INVALID]: 'distribution.error-settings-invalid',
  [ERROR_CODES.RECLAIM_EXCEEDS_WEEK]: 'distribution.error-reclaim-exceeds-week',
  [ERROR_CODES.OUTDATED]: 'distribution.error-outdated',
  [ERROR_CODES.RULE_LIMIT]: 'distribution.error-rule-limit',
  [ERROR_CODES.RULE_NOT_FOUND]: 'distribution.error-rule-not-found',
  [ERROR_CODES.RULE_ORDER_MISMATCH]: 'distribution.error-rule-order',
  [ERROR_CODES.TARGET_UNKNOWN]: 'distribution.error-target-unknown',
  [ERROR_CODES.STORE_UNKNOWN]: 'distribution.error-store-unknown',
};

/** The message that says what went wrong and what to do; any other failure reads as generic. */
export function errorMessageIdOf(error: unknown): string {
  if (!(error instanceof DistributionApiError)) return 'distribution.error-generic';
  const byCode = error.code === undefined ? undefined : CODE_MESSAGE_IDS[error.code];
  if (byCode !== undefined) return byCode;
  if (error.status === 403) return 'distribution.error-forbidden';
  return error.status === 422 ? 'distribution.error-invalid' : 'distribution.error-generic';
}

/** Whether the answer was a 403: the caller lacks a permission, which is a note, not a failure. */
export const isForbidden = (error: unknown): boolean => error instanceof DistributionApiError && error.status === 403;

/** Whether the stored settings no longer parse (409): saving replaces them. */
export const isSettingsInvalid = (error: unknown): boolean =>
  error instanceof DistributionApiError && error.code === ERROR_CODES.SETTINGS_INVALID;
