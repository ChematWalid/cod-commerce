const HALF_PAIR_AT_END = /[\uD800-\uDBFF]$/;
const BREAKS = /[\p{Cc}\p{Zl}\p{Zp}\s]+/gu;
/** Bidi overrides and isolates, which reorder what the merchant reads, and halves of a surrogate pair. */
const UNSAFE = /[\u202A-\u202E\u2066-\u2069\p{Cs}]/gu;

/** `text` cut to `max` characters, never in the middle of a surrogate pair. */
export const cutText = (text: string, max: number): string => text.slice(0, max).replace(HALF_PAIR_AT_END, '');

/** One safe line of at most `max` characters: a control character reads as a space. */
export const lineOf = (text: string, max: number): string =>
  cutText(text.replaceAll(UNSAFE, '').replaceAll(BREAKS, ' ').trim(), max).trim();
