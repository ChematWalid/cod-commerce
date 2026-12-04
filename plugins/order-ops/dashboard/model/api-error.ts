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
] as const;

export const GENERIC_ERROR_MESSAGE_ID = 'order-ops.error-generic';
export const FORBIDDEN_MESSAGE_ID = 'order-ops.error-forbidden';
/** A write dropped because the page's store is no longer the one requests go to. */
export const STORE_SWITCHED_MESSAGE_ID = 'order-ops.error-store-switched';

const FORBIDDEN_CODE = 'FORBIDDEN';
const SHOWN: ReadonlySet<string> = new Set(SHOWN_ERROR_CODES);

function codeOf(error: unknown): string | undefined {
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
