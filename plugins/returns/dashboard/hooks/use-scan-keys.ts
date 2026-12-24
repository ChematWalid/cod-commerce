import { type RefObject, useEffect, useRef } from 'react';
import { type Burst, isShortcut, type KeyPlace, keyed, NO_BURST, type Reading, readingOf } from '../model/scan-burst';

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

/** The code an Enter ended, read with what the scan field holds when it was typed there. */
const readingAt = (ended: Burst, place: KeyPlace, field: HTMLInputElement | null) =>
  readingOf(ended, place === 'scan-field' ? (field?.value ?? '') : null);

/** An Enter that ends a code is the scan's alone: it presses nothing, and what the code typed elsewhere is put back. */
function takeEnter(event: KeyboardEvent, field: HTMLInputElement | null, undo: (() => void) | undefined): void {
  event.preventDefault();
  event.stopPropagation();
  undo?.();
  if (field !== null) field.value = '';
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

/** One listener for every key, so that a code whose typing began in one place and ended in another is still whole. */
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
    const reading = step.ended && readingAt(step.ended, place, field);
    if (reading === undefined) return;
    takeEnter(event, field, undo);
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
