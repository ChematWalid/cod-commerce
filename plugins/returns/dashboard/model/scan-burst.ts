/** Keys typed elsewhere than the scan field, as far as they may be a scanner's. */
export interface Burst {
  readonly text: string;
  readonly at: number;
}

export const NO_BURST: Burst = { text: '', at: 0 };

/** A scanner types a key every few milliseconds; nobody keeps that up by hand, so a field's own typing is left alone. */
const FIELD_GAP_MS = 40;
/** Outside a field nothing else is typed, so a slow reader is still heard. */
const IDLE_GAP_MS = 500;
/** Shorter than any order or tracking number: an Enter after it is a person pressing a button. */
const CODE_MIN_LENGTH = 3;

export interface Key {
  readonly key: string;
  readonly at: number;
  readonly isInField: boolean;
}

export interface Step {
  readonly burst: Burst;
  /** This key began a new burst. */
  readonly isStart: boolean;
  /** The code this Enter ended. */
  readonly code?: string;
}

/** The burst after one more key. Keys that type nothing, as the Shift of a capital, change nothing. */
export function keyed(burst: Burst, { key, at, isInField }: Key): Step {
  const isLate = at - burst.at > (isInField ? FIELD_GAP_MS : IDLE_GAP_MS);
  const text = isLate ? '' : burst.text;
  if (key === 'Enter') {
    const step = { burst: NO_BURST, isStart: false };
    return text.length >= CODE_MIN_LENGTH ? { ...step, code: text } : step;
  }
  if (key.length !== 1) return { burst, isStart: false };
  return { burst: { text: text + key, at }, isStart: text === '' };
}
