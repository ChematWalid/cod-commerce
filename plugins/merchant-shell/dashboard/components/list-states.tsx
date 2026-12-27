import { useLingui } from '@lingui/react';
import { Skeleton } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { TapButton } from './tap-button';

const SKELETON_ROWS = [0, 1, 2, 3];

/** Placeholder rows, announced once to screen readers with the calling plugin's own words. */
export function LoadingRows({ labelId }: { readonly labelId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" aria-busy="true" className="grid gap-2">
      <span className="sr-only">{i18n._(labelId)}</span>
      {SKELETON_ROWS.map((row) => (
        <Skeleton key={row} className="h-16 w-full" />
      ))}
    </div>
  );
}

interface LoadErrorProps {
  readonly messageId: string;
  readonly retryId: string;
  /** Left out where a retry cannot help, such as a refusal for missing permission. */
  readonly onRetry?: (() => void) | undefined;
}

/** A read that failed: what happened, and a retry. */
export function LoadError({ messageId, retryId, onRetry }: LoadErrorProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="grid justify-items-start gap-2 py-4 text-sm">
      <p>{i18n._(messageId)}</p>
      {onRetry !== undefined && (
        <TapButton variant="outline" onClick={onRetry}>
          {i18n._(retryId)}
        </TapButton>
      )}
    </div>
  );
}

interface PagerProps {
  readonly pageInfo: {
    readonly startCursor: string | null;
    readonly endCursor: string | null;
    readonly hasPreviousPage: boolean;
    readonly hasNextPage: boolean;
  };
  readonly busy: boolean;
  /** The calling plugin's catalogue ids for the landmark's name and the two buttons. */
  readonly labelId: string;
  readonly previousId: string;
  readonly nextId: string;
  readonly onPrevious: (cursor: string) => void;
  readonly onNext: (cursor: string) => void;
}

/** Previous and Next over a keyset list; hidden when everything fits on one page. */
export function Pager({ pageInfo, busy, labelId, previousId, nextId, onPrevious, onNext }: PagerProps): ReactNode {
  const { i18n } = useLingui();
  const { startCursor, endCursor, hasPreviousPage, hasNextPage } = pageInfo;
  if (!hasPreviousPage && !hasNextPage) return null;
  return (
    <nav aria-label={i18n._(labelId)} className="flex items-center justify-between gap-2">
      <TapButton
        variant="outline"
        disabled={busy || !hasPreviousPage || startCursor === null}
        onClick={() => {
          if (startCursor !== null) onPrevious(startCursor);
        }}
      >
        {i18n._(previousId)}
      </TapButton>
      <TapButton
        variant="outline"
        disabled={busy || !hasNextPage || endCursor === null}
        onClick={() => {
          if (endCursor !== null) onNext(endCursor);
        }}
      >
        {i18n._(nextId)}
      </TapButton>
    </nav>
  );
}
