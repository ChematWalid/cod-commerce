import { formatOrderNumber } from '@cod/shared';

/** An order number typed with or without its hash. */
const TYPED_ORDER_NUMBER = /^#?\s*(\d+)$/u;

/**
 * The spellings a typed or scanned code may be stored in, as a tracking number or an order number: as typed, in
 * capitals, in lower case, and as the order number it spells (`12` is `#00000012`).
 */
export function codesOf(code: string): string[] {
  const digits = TYPED_ORDER_NUMBER.exec(code.trim())?.[1];
  const number = digits === undefined ? [] : [formatOrderNumber(BigInt(digits))];
  return [...new Set([code, code.toUpperCase(), code.toLowerCase(), ...number])];
}
