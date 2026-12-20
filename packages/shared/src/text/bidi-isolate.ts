const LEFT_TO_RIGHT_ISOLATE = '\u2066';
const FIRST_STRONG_ISOLATE = '\u2068';
const POP_DIRECTIONAL_ISOLATE = '\u2069';

/**
 * `text` as a left-to-right run that right-to-left text around it cannot reorder: a phone, an order number, a money
 * amount or an "x / y" count inside a toast or an interpolated message. JSX uses the shell's `LtrRun` instead.
 */
export const isolateLtr = (text: string | number): string =>
  `${LEFT_TO_RIGHT_ISOLATE}${String(text)}${POP_DIRECTIONAL_ISOLATE}`;

/** A name set apart from the sentence around it: it takes the direction of its own first letter. */
export const isolateName = (text: string): string => `${FIRST_STRONG_ISOLATE}${text}${POP_DIRECTIONAL_ISOLATE}`;
