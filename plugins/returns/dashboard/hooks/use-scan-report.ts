import { useRef, useState } from 'react';
import { createBeeper } from '../model/beep';
import type { ScanReport } from '../model/scan-list';

/** What was last said; `sequence` makes the same words said twice announce twice. */
export interface ScanMessage extends ScanReport {
  readonly sequence: number;
}

/** Says each outcome in text, and in a beep while sound is on. */
export function useScanReport() {
  const [message, setMessage] = useState<ScanMessage | null>(null);
  const [isSoundOn, setIsSoundOn] = useState(true);
  const beep = useRef(createBeeper(() => new AudioContext()));
  const report = (next: ScanReport): void => {
    setMessage((last) => ({ ...next, sequence: (last?.sequence ?? 0) + 1 }));
    if (isSoundOn) beep.current(next.tone);
  };
  return { message, report, isSoundOn, setIsSoundOn };
}
