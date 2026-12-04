/** The stable codes of the order-ops domain errors and refusals; the API surfaces map them, never their messages. */
export const ORDER_OPS_ERROR_CODES = {
  ILLEGAL_TRANSITION: 'order-ops.illegal-transition',
  CANCEL_REASON_REQUIRED: 'order-ops.cancel-reason-required',
  CANCEL_NOTE_REQUIRED: 'order-ops.cancel-note-required',
  CANCEL_REASON_ARCHIVED: 'order-ops.cancel-reason-archived',
  CANCEL_REASON_UNKNOWN: 'order-ops.cancel-reason-unknown',
  PRE_CONFIRM_CHECK_FAILED: 'order-ops.pre-confirm-check-failed',
} as const;

/** What a cancel records when no reason is chosen: the store has none, or does not require one. */
export const NO_REASON_GIVEN = 'no-reason-given';
