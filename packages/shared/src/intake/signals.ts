/**
 * Why an intake is held instead of placed (D3410, D3411, D3424); the last five are the spam engine's (D4504, D4603). A held intake answers with the accepted 201 shape,
 * with `track: null`, and takes no order number.
 */
export const INTAKE_HOLD_REASONS = [
  'TURNSTILE_FAILED',
  'RATE_LIMIT_DEVICE',
  'RATE_LIMIT_IP',
  'RATE_LIMIT_STORE',
  'SPOOL_REPRICE_MISMATCH',
  'SPOOL_REFUSED',
  'TEST_ORDER',
  'JUNK_PHONE',
  'DEVICE_VELOCITY',
  'PHONE_VELOCITY',
  'RULE',
] as const;

/** One of the {@link INTAKE_HOLD_REASONS}. */
export type IntakeHoldReason = (typeof INTAKE_HOLD_REASONS)[number];

/** Facts recorded on an order for the spam review to weigh; none holds the order by itself (D3413). */
export const INTAKE_SIGNAL_FLAGS = ['TURNSTILE_UNAVAILABLE', 'TURNSTILE_MISSING', 'TURNSTILE_DISABLED'] as const;

/** One of the {@link INTAKE_SIGNAL_FLAGS}. */
export type IntakeSignalFlag = (typeof INTAKE_SIGNAL_FLAGS)[number];
