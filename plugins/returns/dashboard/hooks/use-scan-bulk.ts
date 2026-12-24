import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type BulkProcessBody, type BulkProcessResult, RETURN_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { useRef } from 'react';
import { errorMessageIdOf } from '../model/errors';
import { pendingIds, type ScanReport, settled } from '../model/scan-list';
import { useReturnsWrite } from '../queries';
import { useIsShown } from './use-is-shown';
import type { ScanListState } from './use-scan-list';

interface ScanBulkOptions {
  readonly scope: StoreScope | null;
  readonly list: ScanListState;
  readonly report: (report: ScanReport) => void;
}

/** An outcome told after the sheet is gone: it has no status line left, so it is a toast. */
function useBulkTeller(report: ScanBulkOptions['report']): (outcome: ScanReport) => void {
  const { i18n } = useLingui();
  const isShown = useIsShown();
  return (outcome) => {
    if (isShown.current) report(outcome);
    else toast[outcome.tone === 'hit' ? 'success' : 'error'](i18n._(outcome.id, outcome.values));
  };
}

/** Processes every pending scanned return one way, once however often it is pressed. */
export function useScanBulk({ scope, list, report }: ScanBulkOptions) {
  const write = useReturnsWrite<{ results: readonly BulkProcessResult[] }>(scope);
  const isSending = useRef(false);
  const tell = useBulkTeller(report);
  const answered = ({ results }: { results: readonly BulkProcessResult[] }): void => {
    isSending.current = false;
    list.change((current) => settled(current, results));
    const done = results.filter(({ status }) => status === 'done').length;
    const failed = results.length - done;
    tell({ tone: failed === 0 ? 'hit' : 'miss', id: 'returns.scan-bulk-result', values: { done, failed } });
  };
  const refused = (error: unknown): void => {
    isSending.current = false;
    tell({ tone: 'miss', id: errorMessageIdOf(error) });
  };
  const run = (outcome: BulkProcessBody['outcome']): void => {
    const ids = pendingIds(list.held.current);
    if (isSending.current || ids.length === 0) return;
    isSending.current = true;
    void write.mutateAsync({ path: RETURN_ROUTES.bulk, body: { ids, outcome } }).then(answered, refused);
  };
  const sending: readonly string[] = write.isPending ? (write.variables.body as BulkProcessBody).ids : [];
  return { run, pending: write.isPending, sending };
}
