/** Latin digits in both languages, as the dashboard's amounts are written (`formatAmount`). */
const NUMBERING = '-u-nu-latn';

const isArabic = (language: string): boolean => language.split(/[-_]/)[0] === 'ar';

/** The BCP 47 tag a date is written in: the display language with Latin digits. */
const tagOf = (language: string): string => `${isArabic(language) ? 'ar-DZ' : 'en'}${NUMBERING}`;

/** A date and time as "5 Dec 2026, 14:30" in the display language; an unreadable value is shown as it came. */
export function formatDateTime(iso: string, language: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(tagOf(language), { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** The value for a `datetime-local` input from an ISO instant, in the browser's time zone. */
export function localInputValueOf(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The ISO instant of a `datetime-local` value, or null when it is empty or no date. */
export function isoOfLocalInput(value: string): string | null {
  if (value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
