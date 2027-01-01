import { BUSINESS_TIME_ZONE, dayOf, dayStartIn } from '@cod/shared';

export const todayOf = (now: Date): string => dayOf(now, BUSINESS_TIME_ZONE);

/** When money moved on `day`: now if it is today, else as the day began. */
export const momentOn = (day: string, now: Date): Date =>
  todayOf(now) === day ? now : dayStartIn(day, BUSINESS_TIME_ZONE);
