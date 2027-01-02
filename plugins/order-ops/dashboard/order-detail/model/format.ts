import { intlLocaleOf } from '@cod/shared';

/** A date and time as "5 Dec 2026, 14:30" in the display language; an unreadable value is shown as it came. */
export function formatDateTime(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(intlLocaleOf(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    numberingSystem: 'latn',
  }).format(date);
}

/** The ISO instant of a `datetime-local` value, or null when it is empty or no date. */
export function isoOfLocalInput(value: string): string | null {
  if (value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
