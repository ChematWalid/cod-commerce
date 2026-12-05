const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

/** One unit of a stage's length and the catalogue id of its short name (`{count} h`). */
export interface DurationPart {
  readonly count: number;
  readonly unitId: string;
}

const UNIT_IDS = {
  day: 'order-ops.duration-days',
  hour: 'order-ops.duration-hours',
  minute: 'order-ops.duration-minutes',
} as const;

/** The two largest non-zero units of `ms` (days and hours, hours and minutes), or none for under a minute. */
export function durationPartsOf(ms: number): readonly DurationPart[] {
  const totalMinutes = Math.max(0, Math.floor(ms / MS_PER_MINUTE));
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  const totalHours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const hours = totalHours % HOURS_PER_DAY;
  const days = Math.floor(totalHours / HOURS_PER_DAY);
  const parts: DurationPart[] = [
    { count: days, unitId: UNIT_IDS.day },
    { count: hours, unitId: UNIT_IDS.hour },
    { count: minutes, unitId: UNIT_IDS.minute },
  ];
  return parts.filter((part) => part.count > 0).slice(0, 2);
}
