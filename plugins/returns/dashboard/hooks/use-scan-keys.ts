import { type RefObject, useEffect, useRef } from 'react';
import { keyed, NO_BURST } from '../model/scan-burst';

/** Set by a form that a scan could type into: keeps what it holds now and answers how to put it back. */
export type Snapshot = () => () => void;

interface ScanKeysOptions {
  readonly input: RefObject<HTMLInputElement | null>;
  readonly snapshot: RefObject<Snapshot | null>;
  readonly onScan: (code: string) => void;
}

/**
 * Hears a scanner while its field is not focused, as when a dialog lies over it: the code is looked up, its Enter
 * presses nothing, and what it typed into a form is put back.
 */
export function useScanKeys({ input, snapshot, onScan }: ScanKeysOptions): void {
  const latest = useRef(onScan);
  useEffect(() => {
    latest.current = onScan;
  });
  useEffect(() => {
    let burst = NO_BURST;
    let undo: (() => void) | undefined;
    const listen = (event: KeyboardEvent): void => {
      const { target, key, timeStamp: at } = event;
      if (target === input.current) return;
      const isInField = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
      const step = keyed(burst, { key, at, isInField });
      burst = step.burst;
      if (step.isStart) undo = snapshot.current?.();
      // A space in a code must not press the button that happens to have focus.
      if (key === ' ' && !isInField && burst.text.length > 1) event.preventDefault();
      if (step.code === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      undo?.();
      latest.current(step.code);
    };
    window.addEventListener('keydown', listen, true);
    return () => {
      window.removeEventListener('keydown', listen, true);
    };
  }, [input, snapshot]);
}
