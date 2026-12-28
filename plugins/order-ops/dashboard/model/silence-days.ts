import { CARRIER_SILENCE_DAYS } from '@cod/shared';

const WHOLE_NUMBER = /^\d+$/;

/** The days typed; null for an empty box, which keeps the default, and undefined for what the server would refuse. */
export function silenceDaysOf(text: string): number | null | undefined {
  const typed = text.trim();
  if (typed === '') return null;
  const days = WHOLE_NUMBER.test(typed) ? Number(typed) : Number.NaN;
  return days >= CARRIER_SILENCE_DAYS.min && days <= CARRIER_SILENCE_DAYS.max ? days : undefined;
}
