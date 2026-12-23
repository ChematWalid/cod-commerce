import { RATE_LIMITED_DEFAULT_DELAY_SECONDS, RETRY_AFTER_MAX_SECONDS } from './constants';

/** The carrier's own delay when it is one: an adapter may have read a header that is not a number. */
export const waitOf = (seconds: number): number =>
  seconds > 0 ? Math.min(seconds, RETRY_AFTER_MAX_SECONDS) : RATE_LIMITED_DEFAULT_DELAY_SECONDS;
