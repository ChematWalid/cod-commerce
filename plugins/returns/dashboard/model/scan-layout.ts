/** A key by where it sits on the keyboard, which is the same whatever layout the computer is set to. */
export interface PhysicalKey {
  /** `KeyboardEvent.code`. */
  readonly code: string;
  readonly isShift: boolean;
}

const LETTER = /^Key([A-Z])$/;
const DIGIT = /^(Digit|Numpad)(\d)$/;

/** What a US scanner meant by this key; `undefined` for a key no code of ours holds. */
function latinKey({ code, isShift }: PhysicalKey): string | undefined {
  const letter = LETTER.exec(code)?.[1];
  if (letter !== undefined) return isShift ? letter : letter.toLowerCase();
  const [, row, digit] = DIGIT.exec(code) ?? [];
  if (digit !== undefined) {
    if (!isShift || row === 'Numpad') return digit;
    return digit === '3' ? '#' : undefined;
  }
  return code === 'Minus' && !isShift ? '-' : undefined;
}

/**
 * The code a scanner sent, read from its keys: with another layout on, as the Arabic one, the typed characters are not
 * it. `undefined` when any key cannot be read, so nothing is guessed.
 */
export function latinOf(keys: readonly PhysicalKey[]): string | undefined {
  const characters = keys.map(latinKey);
  return characters.length > 0 && characters.every((character) => character !== undefined)
    ? characters.join('')
    : undefined;
}
