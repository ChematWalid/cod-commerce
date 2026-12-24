import { describe, expect, it } from 'vitest';
import { type Burst, isShortcut, keyed, type KeyPlace, NO_BURST, readingOf } from '../../dashboard/model/scan-burst';
import { latinOf } from '../../dashboard/model/scan-layout';

/** `[key, code]`, with `+` before a code held with Shift. */
type Typed = readonly [key: string, code?: string];

interface Typing {
  readonly everyMs?: number;
  readonly place?: KeyPlace;
  readonly from?: number;
  readonly after?: Burst;
}

function type(
  keys: readonly Typed[],
  { everyMs = 10, place = 'elsewhere', from = 1000, after = NO_BURST }: Typing = {},
) {
  let burst = after;
  let ended: Burst | undefined;
  keys.forEach(([key, code = ''], index) => {
    const at = from + index * everyMs;
    const step = keyed(burst, { key, code: code.replace('+', ''), isShift: code.startsWith('+'), at, place });
    burst = step.burst;
    ended = step.ended;
  });
  return { burst, ended };
}

const plain = (text: string): Typed[] => Array.from(text, (key): Typed => [key]);
const ENTER: Typed = ['Enter', 'Enter'];
/** `#12` as the Arabic layout sends a US scanner's keys, with Arabic-Indic digits. */
const ARABIC_DIGITS: Typed[] = [['#', '+Digit3'], ['Shift'], ['١', 'Digit1'], ['٢', 'Digit2']];
/** `bgn`: the first key types two characters, `لا`. */
const ARABIC_LETTERS: Typed[] = [
  ['لا', 'KeyB'],
  ['ل', 'KeyG'],
  ['ى', 'KeyN'],
];

const read = (keys: readonly Typed[], field: string | null = null, typing: Typing = {}) =>
  readingOf(type([...keys, ENTER], typing).ended ?? NO_BURST, field);

describe('a code typed with another keyboard layout', () => {
  it.each([
    ['Arabic letters, one key typing two', ARABIC_LETTERS, 'bgn'],
    ['Arabic-Indic digits', ARABIC_DIGITS, '#12'],
    [
      'capitals, a dash and Latin digits between Arabic letters',
      [
        ['إ', '+KeyY'],
        ['ِ', '+KeyA'],
        ['-', 'Minus'],
        ['7', 'Numpad7'],
      ] as Typed[],
      'YA-7',
    ],
  ])('is read from the keys: %s', (_name, keys, code) => {
    const field = keys.map(([key]) => (key === 'Shift' ? '' : key)).join('');

    expect([read(keys), read(keys, field, { place: 'scan-field' })]).toEqual([{ code }, { code }]);
  });

  it('is left as typed when it can be a code, whatever keys made it', () => {
    expect(read([['Y', '+KeyZ'], ...plain('AL')], 'YAL', { place: 'scan-field' })).toEqual({ code: 'YAL' });
  });

  it.each([
    ['a key no code holds', read([...ARABIC_LETTERS, ['؟', '+Slash']])],
    ['a key that typed something unknown', read([...ARABIC_LETTERS, ['Dead', 'BracketLeft']])],
    ['a pasted text', readingOf(NO_BURST, 'لاىم')],
    ['a text typed partly before', read(ARABIC_LETTERS, 'مملالى', { place: 'scan-field' })],
    ['a text typed slowly', read(ARABIC_LETTERS, 'لالى', { place: 'scan-field', everyMs: 900 })],
  ])('is refused whole, never guessed: %s', (_name, reading) => {
    expect(reading).toEqual({ refusal: 'returns.scan-latin' });
  });

  it('reads no key it does not know', () => {
    expect([latinOf([{ code: 'Slash', isShift: false }]), latinOf([])]).toEqual([undefined, undefined]);
  });
});

describe('a code is looked up whole or not at all', () => {
  it('keeps the start typed in the scan field when a dialog takes the focus', () => {
    const head = type(plain('YAL-1'), { place: 'scan-field' }).burst;
    const tail = type([...plain('23'), ENTER], { from: 1050, after: head }).ended;

    expect(readingOf(tail ?? NO_BURST, null)).toEqual({ code: 'YAL-123' });
  });

  it('keeps the start typed elsewhere when the focus comes back to the field', () => {
    const head = type(plain('YAL-1')).burst;
    const tail = type([...plain('23'), ENTER], { place: 'scan-field', from: 1050, after: head }).ended;

    expect(readingOf(tail ?? NO_BURST, '23')).toEqual({ code: 'YAL-123' });
  });

  it('refuses an end whose start was let go of as another field’s typing', () => {
    // Arrange: a slow scanner in the notes, whose dialog then closes.
    const head = type(plain('YAL-1'), { place: 'field', everyMs: 90 }).burst;

    // Act
    const ended = type([...plain('0123'), ENTER], { from: 1450, after: head }).ended ?? NO_BURST;

    // Assert
    expect([readingOf(ended, null), readingOf(ended, '0123')]).toEqual([
      { refusal: 'returns.scan-again' },
      { refusal: 'returns.scan-again' },
    ]);
  });

  it('is heard at a scanner’s pace, in a field or not', () => {
    const inField = read(plain('#12'), null, { place: 'field' });

    expect([inField, read(plain('#12'))]).toEqual([{ code: '#12' }, { code: '#12' }]);
  });

  it('takes what a person typed in the scan field, however slowly', () => {
    expect(read(plain('#12'), '#12', { place: 'scan-field', everyMs: 900 })).toEqual({ code: '#12' });
  });

  it('does not give back what a person deleted from the scan field', () => {
    const keys: Typed[] = [...plain('ab'), ['Backspace'], ['Backspace'], ['b']];

    expect(read(keys, 'b', { place: 'scan-field' })).toEqual({ code: 'b' });
  });

  it('leaves a person’s Enter alone elsewhere', () => {
    const slow = read(plain('#12'), null, { place: 'field', everyMs: 120 });

    expect([slow, read(plain('12')), readingOf(NO_BURST, '')]).toEqual([undefined, undefined, undefined]);
  });
});

describe('keys that are not a scan', () => {
  const space = (before: string, place: KeyPlace = 'elsewhere') => {
    const burst = type(plain(before)).burst;
    return keyed(burst, { key: ' ', code: 'Space', isShift: false, at: 1100, place }).isSpaceHeld;
  };

  it('lets Space press a button unless it follows part of a code', () => {
    expect([space(''), space(' '), space('YAL'), space('YAL', 'scan-field')]).toEqual([false, false, true, false]);
  });

  it('skips shortcuts but not AltGr', () => {
    const none = { metaKey: false, ctrlKey: false, isAltGraph: false };

    expect([
      isShortcut({ ...none, metaKey: true }),
      isShortcut({ ...none, ctrlKey: true }),
      isShortcut({ ...none, ctrlKey: true, isAltGraph: true }),
      isShortcut(none),
    ]).toEqual([true, true, false, false]);
  });
});
