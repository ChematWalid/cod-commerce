import { latinOf, type PhysicalKey } from './scan-layout';

/** Keys that came one after another, as far as they may be a scanner's. */
export interface Burst {
  readonly text: string;
  readonly keys: readonly PhysicalKey[];
  readonly at: number;
  /** Keys just before these were let go of, so this may be the end of a code. */
  readonly isCut: boolean;
}

export const NO_BURST: Burst = { text: '', keys: [], at: 0, isCut: false };

/** A scanner types a key every few milliseconds; nobody keeps that up by hand, so a field's own typing is left alone. */
const FIELD_GAP_MS = 40;
/** In the scan field and outside any field nothing else is typed, so a slow reader is still heard. */
const IDLE_GAP_MS = 500;
/** Shorter than any order or tracking number: an Enter after it is a person pressing a button. */
const CODE_MIN_LENGTH = 3;
/** A character, or the two that the Arabic layout types with one key; named keys (`Shift`, `Enter`) are not. */
const TYPED = /^(?:.|[^ -~]+)$/u;
const FOREIGN = /[^ -~]/u;
/** Keys that typed something unknown: they spoil a code read from the keys. */
const LOST: ReadonlySet<string> = new Set(['Dead', 'Unidentified']);

/** A person correcting a field: what was typed before is no longer what it holds. */
const EDITS: ReadonlySet<string> = new Set(['Backspace', 'Delete']);

/** Where a key was typed: the scan field, another field, or neither. */
export type KeyPlace = 'scan-field' | 'field' | 'elsewhere';

export interface Key extends PhysicalKey {
  readonly key: string;
  readonly at: number;
  readonly place: KeyPlace;
}

export interface Step {
  readonly burst: Burst;
  /** This key began a new burst. */
  readonly isStart: boolean;
  /** A space inside a code, which must not press the button that happens to have focus. */
  readonly isSpaceHeld: boolean;
  /** The burst this Enter ended. */
  readonly ended?: Burst;
}

function typed(burst: Burst, { key, code, isShift, at }: Key): Burst {
  const text = LOST.has(key) ? '' : key;
  return { ...burst, at, text: burst.text + text, keys: [...burst.keys, { code: text === '' ? '' : code, isShift }] };
}

/** The burst after one more key. Keys that type nothing, as the Shift of a capital, change nothing. */
export function keyed(burst: Burst, next: Key): Step {
  const { key, at, place } = next;
  const gap = at - burst.at;
  const isLate = gap > (place === 'field' ? FIELD_GAP_MS : IDLE_GAP_MS);
  const held = isLate ? { ...NO_BURST, isCut: gap <= IDLE_GAP_MS && burst.text !== '' } : burst;
  const none = { isStart: false, isSpaceHeld: false };
  if (key === 'Enter') return { ...none, burst: NO_BURST, ended: held };
  if (EDITS.has(key)) return { ...none, burst: NO_BURST };
  if (!TYPED.test(key) && !LOST.has(key)) return { ...none, burst };
  const after = typed(held, next);
  const isSpaceHeld = key === ' ' && place === 'elsewhere' && after.text.trim() !== '';
  return { burst: after, isStart: held.text === '', isSpaceHeld };
}

/** What became of an Enter: the code to look up, or why it is refused whole. */
export type Reading = { readonly code: string } | { readonly refusal: string };

/** Whether `field` holds only the end of the burst: its start was typed before the field had focus. */
const startedElsewhere = (text: string, field: string): boolean =>
  text.length >= CODE_MIN_LENGTH && text.length > field.length && text.endsWith(field);

/** Nothing typed, or outside the scan field too little to be more than a person pressing a button. */
const isNoCode = (code: string, field: string | null): boolean =>
  code === '' || (field === null && code.length < CODE_MIN_LENGTH);

/**
 * Reads the code an Enter ends; `field` is what the scan field holds, or null for an Enter typed anywhere else.
 * `undefined` when there is no code, so the Enter is left alone. A code is looked up whole or not at all: never its
 * end, and never a guess at keys typed in another layout.
 */
export function readingOf({ text, keys, isCut }: Burst, field: string | null): Reading | undefined {
  const isFromKeys = field === null || startedElsewhere(text, field);
  const code = isFromKeys ? text : field;
  if (isNoCode(code, field)) return undefined;
  if (isCut && text.endsWith(code)) return { refusal: 'returns.scan-again' };
  if (!FOREIGN.test(code)) return { code };
  const latin = code === text ? latinOf(keys) : undefined;
  return latin === undefined ? { refusal: 'returns.scan-latin' } : { code: latin };
}

interface Modifiers {
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly isAltGraph: boolean;
}

/** A shortcut, not typing. AltGr, which types `#` on French keyboards, reports Ctrl on Windows. */
export const isShortcut = ({ metaKey, ctrlKey, isAltGraph }: Modifiers): boolean => metaKey || (ctrlKey && !isAltGraph);
