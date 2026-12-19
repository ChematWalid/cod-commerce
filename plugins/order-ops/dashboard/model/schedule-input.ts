import { SCHEDULE_MAX_DAYS_AHEAD } from '@cod/shared';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** The `value` of a `datetime-local` input for `at`, in the browser's own zone. */
export function localInputValueOf(at: Date): string {
  const shifted = new Date(at.getTime() - at.getTimezoneOffset() * MINUTE_MS);
  return shifted.toISOString().slice(0, 'YYYY-MM-DDTHH:mm'.length);
}

/** The earliest and latest `datetime-local` values a callback may take from `now`. */
export function scheduleBoundsOf(now: Date): { readonly min: string; readonly max: string } {
  return {
    min: localInputValueOf(now),
    max: localInputValueOf(new Date(now.getTime() + SCHEDULE_MAX_DAYS_AHEAD * DAY_MS)),
  };
}

/**
 * The ISO instant a `datetime-local` value names, or `null` when it is empty, not a date, not in the future or past
 * the {@link SCHEDULE_MAX_DAYS_AHEAD} the API takes (the server checks again).
 */
export function scheduleDateOf(value: string, now: Date): string | null {
  const at = new Date(value);
  const time = at.getTime();
  if (value === '' || Number.isNaN(time)) return null;
  const withinReach = time > now.getTime() && time <= now.getTime() + SCHEDULE_MAX_DAYS_AHEAD * DAY_MS;
  return withinReach ? at.toISOString() : null;
}
