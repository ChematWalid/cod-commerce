import { useRef, useState } from 'react';
import type { ScanList } from '../model/scan-list';

/** The scanned returns; `held` is current at once, for answers that arrive between two renders. */
export function useScanList() {
  const held = useRef<ScanList>([]);
  const [entries, setEntries] = useState<ScanList>(held.current);
  const change = (next: (list: ScanList) => ScanList): void => {
    held.current = next(held.current);
    setEntries(held.current);
  };
  return { entries, held, change };
}

export type ScanListState = ReturnType<typeof useScanList>;
