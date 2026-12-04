import type { SpamSettingsInput } from '@cod/shared';

/** What decides whether a store's daily summary is due: its settings and the local day it last went. */
export interface SummaryState {
  readonly settings: SpamSettingsInput;
  /** `YYYY-MM-DD` in the store's zone; null when it never went. */
  readonly lastSummaryOn: string | null;
}

/** The store-local day (`YYYY-MM-DD`) and time (`HH:mm`) of `now` in `timeZone`. @throws RangeError for a bad zone. */
export function localDayTime(now: Date, timeZone: string): { readonly day: string; readonly time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((p) => p.type === type)?.value ?? '';
  return { day: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
}

/**
 * The local day the store's summary is due for at `now`, or null: the toggle is on, its local time has passed and the
 * summary has not gone for that day. A run after a missed one still sends today's, never an earlier day's (D4505).
 */
export function dueSummaryDay(state: SummaryState, now: Date): string | null {
  const { summaryEnabled, summaryTime, timezone } = state.settings;
  if (!summaryEnabled) return null;
  const local = localDayTime(now, timezone);
  if (local.time < summaryTime) return null;
  if (state.lastSummaryOn !== null && state.lastSummaryOn >= local.day) return null;
  return local.day;
}
