import { z } from 'zod';
import { ASSIGNMENT_MODES, DISTRIBUTION_LIMITS } from './constants';
import defaultsData from './defaults.json';

/** The validation message a PUT answers when `reclaimMinutes` is longer than the week's working time (D4405). */
export const RECLAIM_EXCEEDS_WEEK = 'reclaim-exceeds-week';

const DAYS_A_WEEK = 7;
const MINUTES_PER_HOUR = 60;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/u;

/** Minutes after midnight of an `HH:MM` text (`24:00` is 1440). */
export const minutesOfDay = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
};

const isTimeZone = (zone: string): boolean => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    // Intl throws RangeError for a zone it does not know: that is the "no" answer, not a failure.
    return false;
  }
};

const rangeSchema = z
  .strictObject({ start: z.string().regex(TIME), end: z.string().regex(TIME) })
  .refine(({ start, end }) => start !== '24:00' && minutesOfDay(start) < minutesOfDay(end));

/** One working range of a day; a range never crosses midnight, a night shift is two ranges (`end` may be `24:00`). */
export type WorkingRange = z.output<typeof rangeSchema>;

const isDisjoint = (ranges: readonly WorkingRange[]): boolean => {
  const sorted = ranges.toSorted((a, b) => minutesOfDay(a.start) - minutesOfDay(b.start));
  return sorted.every(
    (range, i) => i === 0 || minutesOfDay(sorted[i - 1]?.end ?? '00:00') <= minutesOfDay(range.start),
  );
};

const daySchema = z.strictObject({
  day: z
    .number()
    .int()
    .min(0)
    .max(DAYS_A_WEEK - 1),
  ranges: z.array(rangeSchema).max(DISTRIBUTION_LIMITS.rangesPerDay).refine(isDisjoint),
});

/** The business's working week in its time zone: exactly seven days, `day` 0 = Sunday, in order. */
export const workingHoursSchema = z.strictObject({
  timeZone: z.string().refine(isTimeZone, { message: 'unknown timezone' }),
  week: z
    .array(daySchema)
    .length(DAYS_A_WEEK)
    .refine((week) => week.every((entry, index) => entry.day === index)),
});

/** A parsed working week; see {@link workingHoursSchema}. */
export type WorkingHours = z.output<typeof workingHoursSchema>;

/** Total working minutes in one week. */
export function weeklyWorkingMinutes(hours: WorkingHours): number {
  return hours.week.reduce(
    (sum, { ranges }) => sum + ranges.reduce((day, { start, end }) => day + minutesOfDay(end) - minutesOfDay(start), 0),
    0,
  );
}

/**
 * The assignment settings of a business (D4405). Strict, and without `turnPointer`: only the pick writes that, so a
 * PUT can never move it. `reclaimMinutes` null switches reclaim off.
 */
export const assignmentSettingsSchema = z
  .strictObject({
    mode: z.enum(ASSIGNMENT_MODES),
    reclaimMinutes: z
      .number()
      .int()
      .min(DISTRIBUTION_LIMITS.reclaimMinutes.min)
      .max(DISTRIBUTION_LIMITS.reclaimMinutes.max)
      .nullable(),
    maxHops: z.number().int().min(DISTRIBUTION_LIMITS.maxHops.min).max(DISTRIBUTION_LIMITS.maxHops.max),
    workingHours: workingHoursSchema,
  })
  .refine(
    ({ reclaimMinutes, workingHours }) =>
      reclaimMinutes === null || reclaimMinutes <= weeklyWorkingMinutes(workingHours),
    {
      message: RECLAIM_EXCEEDS_WEEK,
      path: ['reclaimMinutes'],
    },
  );

/** The settings a business has, or the defaults when it saved none. */
export type AssignmentSettings = z.output<typeof assignmentSettingsSchema>;

/** The settings with when they were last saved, null before the first save. */
export type SavedAssignmentSettings = AssignmentSettings & { readonly updatedAt: string | null };

/** The `updatedAt` the settings of a `PUT /orders/assignment-settings` were read at, next to the settings. */
export const expectedSettingsVersionSchema = z.object({ expectedUpdatedAt: z.iso.datetime().nullable() });

/** The settings of a business that saved none (D4405), read from `defaults.json`; `nobody` changes nothing. */
export const DISTRIBUTION_DEFAULTS: AssignmentSettings = assignmentSettingsSchema.parse(defaultsData);
