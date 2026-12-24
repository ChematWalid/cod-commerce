import { type RefObject, useEffect, useRef } from 'react';
import { isShortcut, type KeyPlace, keyed, NO_BURST, type Reading, readingOf } from '../model/scan-burst';

/** Set by a form that a scan could type into: keeps what it holds now and answers how to put it back. */
export type Snapshot = () => () => void;

interface ScanKeysOptions {
  readonly input: RefObject<HTMLInputElement | null>;
  readonly snapshot: RefObject<Snapshot | null>;
  readonly onRead: (reading: Reading) => void;
}

function placeOf(target: EventTarget | null, input: HTMLInputElement | null): KeyPlace {
  if (target !== null && target === input) return 'scan-field';
  return target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement ? 'field' : 'elsewhere';
}

const keyOf = (event: KeyboardEvent, place: KeyPlace) => ({
  key: event.key,
  code: event.code,
  isShift: event.shiftKey,
  at: event.timeStamp,
  place,
});

const isTyping = (event: KeyboardEvent): boolean =>
  !event.isComposing &&
  !isShortcut({ metaKey: event.metaKey, ctrlKey: event.ctrlKey, isAltGraph: event.getModifierState('AltGraph') });

/**
 * One listener for every key, so that a code whose typing began in one place and ended in another is still whole. Its
 * Enter presses nothing, what it typed into a form is put back, and the scan field is left empty.
 */
function scanListener({ input, snapshot }: Omit<ScanKeysOptions, 'onRead'>, onRead: ScanKeysOptions['onRead']) {
  let burst = NO_BURST;
  let undo: (() => void) | undefined;
  return (event: KeyboardEvent): void => {
    if (!isTyping(event)) {
      // A shortcut may replace what a field holds. `Control` alone is not one yet: AltGr starts with it on Windows.
      if (event.key.length === 1) burst = NO_BURST;
      return;
    }
    const field = input.current;
    const place = placeOf(event.target, field);
    const step = keyed(burst, keyOf(event, place));
    burst = step.burst;
    if (step.isStart) undo = snapshot.current?.();
    if (step.isSpaceHeld) event.preventDefault();
    if (step.ended === undefined) return;
    const reading = readingOf(step.ended, place === 'scan-field' ? (field?.value ?? '') : null);
    if (reading === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    undo?.();
    if (field !== null) field.value = '';
    onRead(reading);
  };
}

/** Hears a scanner wherever focus is, in the scan field or over a dialog. */
export function useScanKeys({ input, snapshot, onRead }: ScanKeysOptions): void {
  const latest = useRef(onRead);
  useEffect(() => {
    latest.current = onRead;
  });
  useEffect(() => {
    const listen = scanListener({ input, snapshot }, (reading) => {
      latest.current(reading);
    });
    window.addEventListener('keydown', listen, true);
    return () => {
      window.removeEventListener('keydown', listen, true);
    };
  }, [input, snapshot]);
}
