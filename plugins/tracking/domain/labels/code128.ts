import patterns from './code128-patterns.json';

const START_B = 104;
const STOP = 106;
const CHECKSUM_MODULUS = 103;
const FIRST_CHARACTER = 32;
/** What set B writes. */
const ENCODABLE = /^[ -~]+$/;

/** Whether Code 128 B can write `value`. */
export const isCode128B = (value: string): boolean => ENCODABLE.test(value);

/**
 * `value` as a Code 128 B barcode (D5208): the widths of its bars and spaces in modules, a bar first.
 *
 * @throws {RangeError} for a text {@link isCode128B} refuses; the text itself is not in the message.
 */
export function code128B(value: string): number[] {
  if (!isCode128B(value)) throw new RangeError('Code 128 B writes printable ASCII only');
  const symbols = Array.from(value, (character) => character.charCodeAt(0) - FIRST_CHARACTER);
  const checksum = symbols.reduce((sum, symbol, index) => sum + symbol * (index + 1), START_B) % CHECKSUM_MODULUS;
  return [START_B, ...symbols, checksum, STOP].flatMap((symbol) => Array.from(patterns[symbol] ?? '', Number));
}
