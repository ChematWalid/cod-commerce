/** A key by where it sits on the keyboard, which is the same whatever layout the computer is set to. */
export interface PhysicalKey {
  /** `KeyboardEvent.code`. */
  readonly code: string;
  readonly isShift: boolean;
}

const LETTER = /^Key([A-Z])$/;
const DIGIT = /^(Digit|Numpad)(\d)$/;

const letterOf = ({ code, isShift }: PhysicalKey): string | undefined => {
  const letter = LETTER.exec(code)?.[1];
  return isShift ? letter : letter?.toLowerCase();
};

/** The top row holds `#` above its 3; the number pad types digits either way. */
const digitOf = ({ code, isShift }: PhysicalKey): string | undefined => {
  const [, row, digit] = DIGIT.exec(code) ?? [];
  if (!isShift || row === 'Numpad') return digit;
  return digit === '3' ? '#' : undefined;
};

const dashOf = ({ code, isShift }: PhysicalKey): string | undefined => (code === 'Minus' && !isShift ? '-' : undefined);

/** What a US scanner meant by this key; `undefined` for a key no code of ours holds. */
const latinKey = (key: PhysicalKey): string | undefined => letterOf(key) ?? digitOf(key) ?? dashOf(key);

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
