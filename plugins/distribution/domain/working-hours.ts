import type { WorkingHours } from '@cod/shared';
import { minutesOfDay } from '@cod/shared';
import { CLOCK_LOOKBACK_DAYS, MS_PER_DAY, MS_PER_MINUTE, MS_PER_SECOND } from './constants';

/** The zone's UTC offset in ms at an instant (ms since the epoch). */
type OffsetAt = (instant: number) => number;

interface Span {
  readonly from: number;
  readonly to: number;
}

function offsetsOf(timeZone: string): OffsetAt {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  return (instant) => {
    const parts = new Map(format.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
    const part = (type: Intl.DateTimeFormatPartTypes): number => parts.get(type) ?? 0;
    const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
    return wall - (instant - (instant % MS_PER_SECOND));
  };
}

/** The first minute in (low, high] whose offset is the one at `high`: where the clock jumps over a DST gap. */
function gapEnd(low: number, high: number, offsetAt: OffsetAt): number {
  const after = offsetAt(high);
  let [below, at] = [low, high];
  while (at - below > MS_PER_MINUTE) {
    const middle = below + (((at - below) / MS_PER_MINUTE) >> 1) * MS_PER_MINUTE;
    if (offsetAt(middle) === after) at = middle;
    else below = middle;
  }
  return at;
}

/**
 * The instant a local wall time (ms, read as if UTC) shows on the zone's clock, with the offset at that boundary, not
 * the day's (D4414). A wall time inside a DST gap never shows: it becomes the gap's end.
 */
function instantOf(wall: number, offsetAt: OffsetAt): number {
  const guess = wall - offsetAt(wall);
  const instant = wall - offsetAt(guess);
  if (instant + offsetAt(instant) === wall) return instant;
  return gapEnd(Math.min(guess, instant), Math.max(guess, instant), offsetAt);
}

/** The working ranges of the local day starting at `dayStart` (wall ms), latest first, as instants. */
function spansOfDay(hours: WorkingHours, dayStart: number, offsetAt: OffsetAt): Span[] {
  const ranges = hours.week[new Date(dayStart).getUTCDay()]?.ranges ?? [];
  const at = (time: string) => instantOf(dayStart + minutesOfDay(time) * MS_PER_MINUTE, offsetAt);
  return ranges
    .toSorted((a, b) => minutesOfDay(b.start) - minutesOfDay(a.start))
    .map(({ start, end }) => ({ from: at(start), to: at(end) }));
}

/**
 * The instant T with exactly `minutes` working minutes between T and `now`, in the business's time zone (D4414): the
 * reclaim clock runs only inside the week's ranges. Null (never reclaim) when the last
 * {@link CLOCK_LOOKBACK_DAYS} days do not hold that many, which is always so for a week without ranges.
 */
export function cutoffBefore(now: Date, minutes: number, hours: WorkingHours): Date | null {
  const offsetAt = offsetsOf(hours.timeZone);
  const end = now.getTime();
  const wallNow = end + offsetAt(end);
  const today = wallNow - (wallNow % MS_PER_DAY);
  const spans = Array.from({ length: CLOCK_LOOKBACK_DAYS }, (_, back) =>
    spansOfDay(hours, today - back * MS_PER_DAY, offsetAt),
  ).flat();
  let remaining = minutes * MS_PER_MINUTE;
  for (const { from, to } of spans) {
    const until = Math.min(to, end);
    if (until <= from) continue;
    if (remaining <= until - from) return new Date(until - remaining);
    remaining -= until - from;
  }
  return null;
}
