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
  return <ShellLoadingRows labelId="tracking.loading" />;
}

/** The shell's failed read with this page's words; no retry where one cannot help. */
export function LoadError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }): ReactNode {
  const onOffer = isForbidden(error) ? undefined : onRetry;
  return <ShellLoadError messageId={errorMessageIdOf(error)} retryId="tracking.retry" onRetry={onOffer} />;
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
