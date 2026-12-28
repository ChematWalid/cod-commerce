import type { Contradiction } from './end-correction';
import {
  MOVE_CONFLICT_CODE,
  PARCEL_ACTION_ERROR_CODES as P,
  TRACKING_ACTION_CODES as A,
  TRACKING_ERROR_CODES as E,
} from '@cod/shared';

/** A refusal of the tracking page's requests: its status and the stable `code` of its body. */
export class TrackingApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly contradiction: Contradiction | null = null,
  ) {
    super(`The tracking API answered ${String(status)}`);
    this.name = 'TrackingApiError';
  }
}

export const GENERIC_ERROR_ID = 'tracking.error-generic';

const CODE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  [E.INVALID_INPUT]: 'tracking.code-invalid-input',
  [E.NOT_FOUND]: 'tracking.code-not-found',
  [E.NOT_MANUAL_CARRIER]: 'tracking.code-not-manual',
  [E.PARCEL_FINISHED]: 'tracking.code-finished',
  [E.ORDER_NOT_CLOSABLE]: 'tracking.code-not-closable',
  [E.PARCEL_BUSY]: 'tracking.code-busy',
  [E.ORDER_MARKED_DELIVERED]: 'tracking.code-order-delivered',
  [E.ORDER_NOT_SHIPPED]: 'tracking.code-order-not-shipped',
  [E.LOST_DATE_INVALID]: 'tracking.code-lost-date',
  [E.END_CHANGED]: 'tracking.code-end-changed',
  [E.END_IS_THE_CARRIERS]: 'tracking.code-end-is-the-carriers',
  [E.CORRECTION_REASON_REQUIRED]: 'tracking.code-correction-reason',
  [E.RETURNS_CONTRADICTED]: 'tracking.code-returns-contradicted',
  [E.BATCH_NOT_FOUND]: 'tracking.code-batch-not-found',
  [E.LABEL_STATUS_NOT_FOUND]: 'tracking.code-label-status-not-found',
  [E.LABEL_STATUS_UNUSABLE]: 'tracking.code-label-status-unusable',
  [E.CARRIER_LABEL_UNAVAILABLE]: 'tracking.code-carrier-label',
  [E.LABELS_BUSY]: 'tracking.code-labels-busy',
  [E.LABELS_FAILED]: 'tracking.code-labels-failed',
  [A.NOT_SUPPORTED]: 'tracking.code-not-supported',
  [A.STAGE_NOT_ELIGIBLE]: 'tracking.code-stage',
  [A.CARRIER_REFUSED_CANCEL]: 'tracking.code-refused-cancel',
  [A.VALIDATION_REFUSED]: 'tracking.code-refused-validation',
  [P.SETTLE_FAILED]: 'tracking.code-settle-failed',
  [P.NO_ANSWER]: 'tracking.code-no-answer',
  [P.UNAVAILABLE]: 'tracking.code-unavailable',
  [P.AUTH_FAILED]: 'tracking.code-auth-failed',
  [P.RATE_LIMITED]: 'tracking.code-rate-limited',
  [P.ACCOUNT_NOT_FOUND]: 'tracking.code-account-not-found',
  [P.BUSINESS_SUSPENDED]: 'tracking.code-suspended',
  [MOVE_CONFLICT_CODE]: 'tracking.code-move-conflict',
};

/** The codes with a sentence of their own, for the completeness test. */
export const SHOWN_CODES: readonly string[] = Object.keys(CODE_MESSAGE_IDS);

export const codeMessageIdOf = (code: string | undefined): string =>
  (code === undefined ? undefined : CODE_MESSAGE_IDS[code]) ?? GENERIC_ERROR_ID;

const FORBIDDEN_STATUS = 403;
const NOT_FOUND_STATUS = 404;
const TOO_MANY_STATUS = 429;

export const isForbidden = (error: unknown): boolean =>
  error instanceof TrackingApiError && error.status === FORBIDDEN_STATUS;

/** The parcel is not there any more, or not for this member. */
export const isNotFound = (error: unknown): boolean =>
  error instanceof TrackingApiError && error.status === NOT_FOUND_STATUS;

/** Past the hourly budget of label files, the one budget of these routes; its answer names no code. */
const isOverBudget = (error: unknown): boolean =>
  error instanceof TrackingApiError && error.status === TOO_MANY_STATUS && error.code === undefined;

export const isUnknownOutcome = (error: unknown): boolean => error instanceof Error && error.name === 'TimeoutError';

export const contradictionIn = (error: unknown): Contradiction | null =>
  error instanceof TrackingApiError ? error.contradiction : null;

export const mayHaveSaved = (error: unknown): boolean => error === null || isUnknownOutcome(error);

const CHANGED_MEANWHILE: ReadonlySet<string | undefined> = new Set([E.END_CHANGED, E.PARCEL_FINISHED]);

export const closesEndDialog = (error: unknown): boolean =>
  mayHaveSaved(error) || (error instanceof TrackingApiError && CHANGED_MEANWHILE.has(error.code));

export function errorMessageIdOf(error: unknown): string {
  if (isUnknownOutcome(error)) return 'tracking.error-unknown-outcome';
  if (isForbidden(error)) return 'tracking.error-forbidden';
  if (isOverBudget(error)) return 'tracking.error-label-budget';
  return codeMessageIdOf(error instanceof TrackingApiError ? error.code : undefined);
}
