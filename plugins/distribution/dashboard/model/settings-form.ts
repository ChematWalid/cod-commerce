import {
  type AssignmentMode,
  type AssignmentSettings,
  assignmentSettingsSchema,
  DISTRIBUTION_DEFAULTS,
  DISTRIBUTION_LIMITS,
  minutesOfDay,
  weeklyWorkingMinutes,
  type WorkingRange,
} from '@cod/shared';

/** One day of the form: a closed day has no ranges, an open one has at least one. */
export interface DayForm {
  readonly closed: boolean;
  readonly ranges: readonly WorkingRange[];
}

/** The settings as the fields hold them: numbers stay text until saved, so a half-typed value is not lost. */
export interface SettingsForm {
  readonly mode: AssignmentMode;
  readonly reclaimOn: boolean;
  readonly reclaimMinutes: string;
  readonly maxHops: string;
  readonly timeZone: string;
  readonly days: readonly DayForm[];
}

/** The messages of one day: one for the day itself, one per range (by place; `undefined` = fine). */
export interface DayErrors {
  readonly day?: string;
  readonly ranges: readonly (string | undefined)[];
}

/** The id of the catalogue message each error shows, by field; `days` is in the form's day order. */
export interface FormErrors {
  readonly reclaimMinutes?: string;
  readonly maxHops?: string;
  readonly timeZone?: string;
  readonly days: readonly DayErrors[];
}

/** Whether any message is set. */
export const hasErrors = (errors: FormErrors): boolean =>
  errors.reclaimMinutes !== undefined ||
  errors.maxHops !== undefined ||
  errors.timeZone !== undefined ||
  errors.days.some(({ day, ranges }) => day !== undefined || ranges.some((message) => message !== undefined));

/** The range a day gets when it opens: the first one the defaults have, so the hours stay data. */
const DEFAULT_RANGE: WorkingRange = DISTRIBUTION_DEFAULTS.workingHours.week.flatMap(({ ranges }) => ranges)[0] ?? {
  start: '09:00',
  end: '18:00',
};

/** The form of stored settings; reclaim off shows the shortest allowed time ready for when it is switched on. */
export function formOfSettings(settings: AssignmentSettings): SettingsForm {
  return {
    mode: settings.mode,
    reclaimOn: settings.reclaimMinutes !== null,
    reclaimMinutes: String(settings.reclaimMinutes ?? DISTRIBUTION_LIMITS.reclaimMinutes.min),
    maxHops: String(settings.maxHops),
    timeZone: settings.workingHours.timeZone,
    days: settings.workingHours.week.map(({ ranges }) => ({ closed: ranges.length === 0, ranges })),
  };
}

/** A day opened or closed: opening a closed day brings the default range back. */
export const withDayClosed = (day: DayForm, closed: boolean): DayForm =>
  closed ? { closed, ranges: [] } : { closed, ranges: day.ranges.length > 0 ? day.ranges : [DEFAULT_RANGE] };

const wholeNumber = (text: string): number | null => (/^\d+$/u.test(text.trim()) ? Number(text) : null);

const outside = (value: number | null, { min, max }: { min: number; max: number }): boolean =>
  value === null || value < min || value > max;

const overlaps = (ranges: readonly WorkingRange[], range: WorkingRange): boolean =>
  ranges.some(
    (other) =>
      other !== range &&
      minutesOfDay(other.start) < minutesOfDay(range.end) &&
      minutesOfDay(range.start) < minutesOfDay(other.end),
  );

function rangeError(ranges: readonly WorkingRange[], range: WorkingRange): string | undefined {
  if (range.start === '' || range.end === '') return 'distribution.error-range-empty';
  if (minutesOfDay(range.start) >= minutesOfDay(range.end)) return 'distribution.error-range-order';
  return overlaps(ranges, range) ? 'distribution.error-range-overlap' : undefined;
}

const dayErrorsOf = (day: DayForm): DayErrors => ({
  ...(!day.closed && day.ranges.length === 0 && { day: 'distribution.error-day-empty' }),
  ranges: day.ranges.map((range) => rangeError(day.ranges, range)),
});

const weekMinutesOf = (days: readonly DayForm[], timeZone: string): number =>
  weeklyWorkingMinutes({ timeZone, week: days.map(({ ranges }, day) => ({ day, ranges: [...ranges] })) });

function reclaimError(form: SettingsForm): string | undefined {
  if (!form.reclaimOn) return undefined;
  const minutes = wholeNumber(form.reclaimMinutes);
  if (outside(minutes, DISTRIBUTION_LIMITS.reclaimMinutes) || minutes === null) return 'distribution.error-minutes';
  return minutes > weekMinutesOf(form.days, form.timeZone) ? 'distribution.error-reclaim-exceeds-week' : undefined;
}

/** What the form says wrong, field by field, before anything is sent; the server checks again. */
export function errorsOf(form: SettingsForm): FormErrors {
  const reclaimMinutes = reclaimError(form);
  return {
    ...(reclaimMinutes !== undefined && { reclaimMinutes }),
    ...(outside(wholeNumber(form.maxHops), DISTRIBUTION_LIMITS.maxHops) && { maxHops: 'distribution.error-hops' }),
    ...(form.timeZone === '' && { timeZone: 'distribution.error-time-zone' }),
    days: form.days.map(dayErrorsOf),
  };
}

/** The settings a form with no errors stands for; `null` when the shared schema still refuses them. */
export function settingsOfForm(form: SettingsForm): AssignmentSettings | null {
  if (hasErrors(errorsOf(form))) return null;
  const parsed = assignmentSettingsSchema.safeParse({
    mode: form.mode,
    reclaimMinutes: form.reclaimOn ? Number(form.reclaimMinutes) : null,
    maxHops: Number(form.maxHops),
    workingHours: { timeZone: form.timeZone, week: form.days.map(({ ranges }, day) => ({ day, ranges: [...ranges] })) },
  });
  return parsed.success ? parsed.data : null;
}
