const DAY_MS = 86_400_000;
const SECOND_MS = 1000;
const ISO_MONTH_LENGTH = 'YYYY-MM'.length;
const ISO_DAY_LENGTH = 'YYYY-MM-DD'.length;
const DATE_TIME_LENGTH = 'YYYY-MM-DDTHH:mm'.length;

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
export function dayStartIn(day: string, timeZone: string): Date {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  const guess = midnight - offsetAt(midnight, timeZone);
  return new Date(midnight - offsetAt(guess, timeZone));
}

/** The day (`YYYY-MM-DD`) `at` falls on in `timeZone`. */
export const dayOf = (at: Date, timeZone: string): string => dateTimeOf(at, timeZone).slice(0, ISO_DAY_LENGTH);

/** `at` as the wall clock of `timeZone` reads it: `YYYY-MM-DD HH:mm`. */
export const dateTimeOf = (at: Date, timeZone: string): string => {
  const second = Math.floor(at.getTime() / SECOND_MS) * SECOND_MS;
  return new Date(second + offsetAt(second, timeZone)).toISOString().slice(0, DATE_TIME_LENGTH).replace('T', ' ');
};

/** The day (`YYYY-MM-DD`) that is `count` days after `day`. */
export const daysAfter = (day: string, count: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, ISO_DAY_LENGTH);

/** The first and the last day of the month of `day`. */
export const monthOf = (day: string): { readonly first: string; readonly last: string } => {
  const month = day.slice(0, ISO_MONTH_LENGTH);
  const [year, number] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, ISO_DAY_LENGTH);
  return { first: `${month}-01`, last };
};

/** A range of whole days in `timeZone`: from the start of `first`, and before the start of the day after `last`. */
export interface DayRange {
  readonly from: Date | undefined;
  readonly before: Date | undefined;
}

/** The {@link DayRange} of the days picked; an absent day leaves its side open. */
export function dayRangeIn(first: string | undefined, last: string | undefined, timeZone: string): DayRange {
  return {
    from: first === undefined ? undefined : dayStartIn(first, timeZone),
    before: last === undefined ? undefined : dayStartIn(daysAfter(last, 1), timeZone),
  };
}
