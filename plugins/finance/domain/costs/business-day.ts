import { BUSINESS_TIME_ZONE, dayOf, dayStartIn } from '@cod/shared';

export const todayOf = (now: Date): string => dayOf(now, BUSINESS_TIME_ZONE);

export const nowOrStartOf = (day: string, now: Date): Date =>
  todayOf(now) === day ? now : dayStartIn(day, BUSINESS_TIME_ZONE);
