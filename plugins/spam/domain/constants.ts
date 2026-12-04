import { SPAM_SETTINGS_DEFAULTS, type SpamLevel } from '@cod/shared';

/** How far back a device's submits, numbers and wilayas count (D4503): 24 hours, sliding. */
export const VELOCITY_WINDOW_MS = 86_400_000;

/** Valkey key part of a device's velocity sets: `{APP_ENV}:spam:velocity:{businessId}:{deviceKey}:{kind}` (D4503). */
export const VELOCITY_KEY_PART = 'spam:velocity';

/** Longest wait for Valkey before a submit is weighed without velocity (fail open, D4503). */
export const VELOCITY_VALKEY_TIMEOUT_MS = 250;

/** The protection level of a store that saved no spam settings (D4505). */
export const DEFAULT_SPAM_LEVEL: SpamLevel = SPAM_SETTINGS_DEFAULTS.level;
