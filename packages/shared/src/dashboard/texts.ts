/** What stands between two names of a list in the display language. */
export const separatorOf = (language: string): string => (language.startsWith('ar') ? '، ' : ', ');

const FIELD_DIGITS = 2;
const two = (value: number): string => String(value).padStart(FIELD_DIGITS, '0');

/** A moment as a `datetime-local` field takes it, in the browser's time zone. */
export const localMinuteOf = (at: Date): string =>
  `${String(at.getFullYear())}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
