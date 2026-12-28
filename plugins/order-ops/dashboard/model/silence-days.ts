import { CARRIER_SILENCE_DAYS } from '@cod/shared';

const WHOLE_NUMBER = /^\d+$/;

export function silenceDaysOf(text: string): number | null | undefined {
  const typed = text.trim();
  if (typed === '') return null;
  const days = WHOLE_NUMBER.test(typed) ? Number(typed) : Number.NaN;
  return days >= CARRIER_SILENCE_DAYS.min && days <= CARRIER_SILENCE_DAYS.max ? days : undefined;
}
