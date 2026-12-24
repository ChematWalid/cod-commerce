import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type BulkProcessBody, type BulkProcessResult, RETURN_ROUTES } from '@cod/shared';
import { useRef } from 'react';
import { errorMessageIdOf } from '../model/errors';
import { pendingIds, type ScanReport, settled } from '../model/scan-list';
import { useReturnsWrite } from '../queries';
import type { ScanListState } from './use-scan-list';

interface ScanBulkOptions {
  readonly scope: StoreScope | null;
  readonly list: ScanListState;
  readonly report: (report: ScanReport) => void;
}

/** Processes every pending scanned return one way, once however often it is pressed. */
export function useScanBulk({ scope, list, report }: ScanBulkOptions) {
  const write = useReturnsWrite<{ results: readonly BulkProcessResult[] }>(scope);
  const isSending = useRef(false);
  const run = (outcome: BulkProcessBody['outcome']): void => {
    const ids = pendingIds(list.held.current);
    if (isSending.current || ids.length === 0) return;
    isSending.current = true;
    write.mutate(
      { path: RETURN_ROUTES.bulk, body: { ids, outcome } },
      {
        onSuccess: ({ results }) => {
          list.change((current) => settled(current, results));
          const done = results.filter(({ status }) => status === 'done').length;
          const failed = results.length - done;
          const tone = failed === 0 ? 'hit' : 'miss';
          report({ tone, id: 'returns.scan-bulk-result', values: { done, failed } });
        },
        onError: (error) => {
          report({ tone: 'miss', id: errorMessageIdOf(error) });
        },
        onSettled: () => {
          isSending.current = false;
        },
      },
    );
  };
  return { run, pending: write.isPending };
}
