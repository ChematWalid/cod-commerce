import { RETURN_CODE_MESSAGE_IDS } from './return-messages';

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
  // What an order action (confirm, cancel, schedule, set status, restore) can refuse with.
  'order-ops.confirm-blocked',
  'order-ops.cancel-reason-required',
  'order-ops.cancel-note-required',
  'order-ops.cancel-reason-archived',
  'order-ops.restore-out-of-stock',
  'order-ops.restore-lines-cancelled',
  'order-ops.restore-offer-limit',
  'order-ops.cancel-fulfilment-first',
  'order-ops.parcel-in-doubt',
  'order-ops.parcel-answer-forbidden',
  'order-ops.parcel-answer-outdated',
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
  'order-ops.edit-permission-required',
  'order-ops.client-history-refused',
  'order-ops.order-out-of-stock',
  'order-ops.pack-refused',
  'order-ops.too-many-units',
  'order-ops.too-many-products',
  'order-ops.delivery-unavailable',
  'order-ops.edit-delivery-unpriced',
  'order-ops.order-changed',
  'order-ops.store-unavailable',
  'order-ops.idempotency-key-required',
  'order-ops.idempotency-key-reused',
  'order-ops.idempotency-claim-unfinished',
  'order-ops.edit-variant-unavailable',
  'order-ops.order-total-changed',
  // What a duplicate merge, or the restore of a merged-away order, can refuse with (P4.S5b).
  'order-ops.order-merge-no-twin',
  'order-ops.order-merge-not-pending',
  'order-ops.order-merge-restore-refused',
  'order-ops.order-merge-too-large',
  'order-ops.exchange-restore-refused',
  'order-ops.found-parcel-restore-refused',
  // A bulk change's order that failed for a fault of the server.
  'order-ops.bulk-internal',
  // What an export can refuse with.
  'order-ops.export-too-many-rows',
  'order-ops.list-store-refused',
  'order-ops.list-stock-refused',
] as const;

/** A pre-confirm check refused the confirm; the server's sentence says why. */
export const CONFIRM_BLOCKED_CODE = 'order-ops.confirm-blocked';
export const GENERIC_ERROR_MESSAGE_ID = 'order-ops.error-generic';
export const FORBIDDEN_MESSAGE_ID = 'order-ops.error-forbidden';
/** A write dropped because the page's store is no longer the one requests go to. */
export const STORE_SWITCHED_MESSAGE_ID = 'order-ops.error-store-switched';

const FORBIDDEN_CODE = 'FORBIDDEN';
const FORBIDDEN_STATUS = 403;
const SHOWN: ReadonlySet<string> = new Set(SHOWN_ERROR_CODES);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The code of a GraphQL error (`extensions.code`) or of a REST refusal (`code`, with its HTTP `status`). */
export function codeOf(error: unknown): string | undefined {
  if (!isRecord(error)) return undefined;
  const code = isRecord(error['extensions']) ? error['extensions']['code'] : error['code'];
  return typeof code === 'string' ? code : undefined;
}

/** The catalogue id of a failed call: the code's own sentence, forbidden, or a generic one. */
export function errorMessageIdOf(error: unknown): string {
  const code = codeOf(error);
  const returnsMessageId = code === undefined ? undefined : RETURN_CODE_MESSAGE_IDS[code];
  if (returnsMessageId !== undefined) return returnsMessageId;
  if (code === FORBIDDEN_CODE || (isRecord(error) && error['status'] === FORBIDDEN_STATUS)) return FORBIDDEN_MESSAGE_ID;
  if (code === undefined) return GENERIC_ERROR_MESSAGE_ID;
  return SHOWN.has(code) ? code : GENERIC_ERROR_MESSAGE_ID;
}
