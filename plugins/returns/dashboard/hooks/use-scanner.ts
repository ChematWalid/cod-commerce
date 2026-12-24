import { RETURN_ROUTES, type ReturnRow } from '@cod/shared';
import { useRef } from 'react';
import { returnsRequest } from '../api';
import { missOf, reportOf, type ScanReport, scannedInto } from '../model/scan-list';
import type { ScanListState } from './use-scan-list';

interface ScannerOptions {
  readonly list: ScanListState;
  readonly report: (report: ScanReport) => void;
  /** Called for the return that a lone scan added to an empty list. */
  readonly onFirst: (id: string) => void;
}

/** Looks each typed code up. A code already being looked up is ignored, so a double read adds nothing twice. */
export function useScanner({ list, report, onFirst }: ScannerOptions): (text: string) => Promise<void> {
  const asking = useRef(new Set<string>());
  const take = (rows: readonly ReturnRow[]): void => {
    const wasEmpty = list.held.current.length === 0;
    const scanned = scannedInto(list.held.current, rows);
    list.change(() => scanned.list);
    report(reportOf(rows, scanned));
    const [first, ...others] = scanned.added;
    if (wasEmpty && first !== undefined && others.length === 0 && asking.current.size === 0) onFirst(first.id);
  };
  return async (text) => {
    const code = text.trim();
    if (code === '' || asking.current.has(code)) return;
    asking.current.add(code);
    try {
      const params = { code };
      const { items } = await returnsRequest<{ items: readonly ReturnRow[] }>(RETURN_ROUTES.scan, { params });
      asking.current.delete(code);
      take(items);
    } catch (error: unknown) {
      report(missOf(error));
    } finally {
      asking.current.delete(code);
    }
  };
}
