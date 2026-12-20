const DAY_MS = 86_400_000;
const ISO_DAY_LENGTH = 'YYYY-MM-DD'.length;

/** How far `timeZone`'s wall clock is ahead of UTC at `at` (a whole second), in ms. @throws RangeError for a bad zone */
function offsetAt(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  return wall - at;
}

/** The instant `day` (`YYYY-MM-DD`) starts in `timeZone`; the second offset read keeps a daylight saving day right. */
function dayStartIn(day: string, timeZone: string): Date {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  const guess = midnight - offsetAt(midnight, timeZone);
  return new Date(midnight - offsetAt(guess, timeZone));
}

const nextDay = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, ISO_DAY_LENGTH);

/** A range of whole days in `timeZone`: from the start of `first`, and before the start of the day after `last`. */
export interface DayRange {
  readonly from: Date | undefined;
  readonly before: Date | undefined;
}

/** The {@link DayRange} of the days picked; an absent day leaves its side open. */
export function dayRangeIn(first: string | undefined, last: string | undefined, timeZone: string): DayRange {
  return {
    from: first === undefined ? undefined : dayStartIn(first, timeZone),
    before: last === undefined ? undefined : dayStartIn(nextDay(last), timeZone),
  };
}
