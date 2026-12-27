import {
  LoadError as ShellLoadError,
  LoadingRows as ShellLoadingRows,
  TapButton,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { errorMessageIdOf, isForbidden } from '../model/errors';

/** The shell's placeholder rows with this page's words. */
export function LoadingRows(): ReactNode {
  return <ShellLoadingRows labelId="returns.loading" />;
}

/** The shell's failed read with this page's words; no retry where one cannot help. */
export function LoadError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }): ReactNode {
  const onOffer = isForbidden(error) ? undefined : onRetry;
  return <ShellLoadError messageId={errorMessageIdOf(error)} retryId="returns.retry" onRetry={onOffer} />;
}

interface EmptyListProps {
  readonly narrowed: boolean;
  /** The To process tab, where nothing is good news. */
  readonly isQueue: boolean;
  readonly onClear: () => void;
}

export function EmptyList({ narrowed, isQueue, onClear }: EmptyListProps): ReactNode {
  const { i18n } = useLingui();
  const none = isQueue
    ? { title: 'returns.queue-empty-title', body: 'returns.queue-empty-body' }
    : { title: 'returns.empty-title', body: 'returns.empty-body' };
  const words = narrowed ? { title: 'returns.no-match-title', body: 'returns.no-match-body' } : none;
  return (
    <div className="grid justify-items-center gap-3">
      <EmptyState title={i18n._(words.title)} description={i18n._(words.body)} />
      {narrowed && (
        <TapButton variant="outline" onClick={onClear}>
          {i18n._('returns.clear-filters')}
        </TapButton>
      )}
    </div>
  );
}
