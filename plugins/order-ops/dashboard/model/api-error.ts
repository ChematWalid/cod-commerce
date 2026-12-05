/**
 * The order-ops codes the settings writes answer with; each is its own catalogue id. A unit test checks each against
 * the domain's `ORDER_OPS_ERROR_CODES`, which a dashboard may not import (D92).
 */
export const SHOWN_ERROR_CODES = [
  'order-ops.name-taken',
  'order-ops.invalid-input',
  'order-ops.settings-conflict',
  'order-ops.cancel-reason-unknown',
  'order-ops.custom-status-unknown',
  'order-ops.order-not-found',
  'order-ops.illegal-transition',
  'order-ops.move-conflict',
  'order-ops.cancel-reason-required',
  'order-ops.cancel-note-required',
  'order-ops.cancel-reason-archived',
  'order-ops.restore-out-of-stock',
  'order-ops.restore-lines-cancelled',
  'order-ops.cancel-fulfilment-first',
  'order-ops.confirm-blocked',
  'order-ops.pre-confirm-check-failed',
  'order-ops.device-missing',
  'order-ops.order-not-pending',
  'order-ops.order-status-unknown',
  'order-ops.comment-limit-reached',
  'order-ops.order-not-editable',
  'order-ops.edit-payment-locked',
  'order-ops.nothing-to-edit',
  'order-ops.manual-discount-exceeds-goods',
  'order-ops.discount-permission-required',
  'order-ops.client-history-refused',
  'order-ops.order-out-of-stock',
  'order-ops.delivery-unavailable',
  'order-ops.order-changed',
  'order-ops.store-unavailable',
  'order-ops.idempotency-key-required',
  'order-ops.idempotency-key-reused',
  'order-ops.idempotency-claim-unfinished',
  'order-ops.edit-variant-unavailable',
  'order-ops.order-total-changed',
] as const;

export const GENERIC_ERROR_MESSAGE_ID = 'order-ops.error-generic';
export const FORBIDDEN_MESSAGE_ID = 'order-ops.error-forbidden';
/** A write dropped because the page's store is no longer the one requests go to. */
export const STORE_SWITCHED_MESSAGE_ID = 'order-ops.error-store-switched';

const FORBIDDEN_CODE = 'FORBIDDEN';
const SHOWN: ReadonlySet<string> = new Set(SHOWN_ERROR_CODES);

/** The `extensions.code` of a failed call, when it has one. */
export function codeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('extensions' in error)) return undefined;
  const { extensions } = error;
  if (typeof extensions !== 'object' || extensions === null || !('code' in extensions)) return undefined;
  return typeof extensions.code === 'string' ? extensions.code : undefined;
}

/** The catalogue id of a failed call: the order-ops code's own sentence, forbidden, or a generic one. */
export function errorMessageIdOf(error: unknown): string {
  const code = codeOf(error);
  if (code === FORBIDDEN_CODE) return FORBIDDEN_MESSAGE_ID;
  return code !== undefined && SHOWN.has(code) ? code : GENERIC_ERROR_MESSAGE_ID;
}
