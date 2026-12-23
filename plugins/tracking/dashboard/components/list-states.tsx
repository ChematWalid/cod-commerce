import type { TrackingListPage } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { EmptyState, Skeleton } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { errorMessageIdOf, isForbidden } from '../model/errors';
import { TapButton } from './atoms';

const SKELETON_ROWS = [0, 1, 2, 3];

/** Placeholder rows, announced once to screen readers. */
export function LoadingRows(): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" aria-busy="true" className="grid gap-2">
      <span className="sr-only">{i18n._('tracking.loading')}</span>
      {SKELETON_ROWS.map((row) => (
        <Skeleton key={row} className="h-16 w-full" />
      ))}
    </div>
  );
}

/** A read that failed: what happened, and a retry unless a retry cannot help. */
export function LoadError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="grid justify-items-start gap-2 py-4 text-sm">
      <p>{i18n._(errorMessageIdOf(error))}</p>
      {!isForbidden(error) && (
        <TapButton variant="outline" onClick={onRetry}>
          {i18n._('tracking.retry')}
        </TapButton>
      )}
    </div>
  );
}

/** A poll that kept failing, and a way to ask again. */
export function PollFailed({ onRetry }: { readonly onRetry: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="grid justify-items-start gap-2 text-sm">
      <p>{i18n._('tracking.poll-failed')}</p>
      <TapButton variant="outline" onClick={onRetry}>
        {i18n._('tracking.retry')}
      </TapButton>
    </div>
  );
}

export function EmptyList({
  narrowed,
  onClear,
}: {
  readonly narrowed: boolean;
  readonly onClear: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  const words = narrowed
    ? { title: 'tracking.no-match-title', body: 'tracking.no-match-body' }
    : { title: 'tracking.empty-title', body: 'tracking.empty-body' };
  return (
    <div className="grid justify-items-center gap-3">
      <EmptyState title={i18n._(words.title)} description={i18n._(words.body)} />
      {narrowed && (
        <TapButton variant="outline" onClick={onClear}>
          {i18n._('tracking.clear-filters')}
        </TapButton>
      )}
    </div>
  );
}

interface PagerProps {
  readonly pageInfo: TrackingListPage['pageInfo'];
  readonly busy: boolean;
  readonly onPrevious: (cursor: string) => void;
  readonly onNext: (cursor: string) => void;
}

/** Previous and Next over the keyset list; hidden when everything fits on one page. */
export function Pager({ pageInfo, busy, onPrevious, onNext }: PagerProps): ReactNode {
  const { i18n } = useLingui();
  const { startCursor, endCursor, hasPreviousPage, hasNextPage } = pageInfo;
  if (!hasPreviousPage && !hasNextPage) return null;
  return (
    <nav aria-label={i18n._('tracking.pager')} className="flex items-center justify-between gap-2">
      <TapButton
        variant="outline"
        disabled={busy || !hasPreviousPage || startCursor === null}
        onClick={() => {
          if (startCursor !== null) onPrevious(startCursor);
        }}
      >
        {i18n._('tracking.previous')}
      </TapButton>
      <TapButton
        variant="outline"
        disabled={busy || !hasNextPage || endCursor === null}
        onClick={() => {
          if (endCursor !== null) onNext(endCursor);
        }}
      >
        {i18n._('tracking.next')}
      </TapButton>
    </nav>
  );
}
