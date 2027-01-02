import { LoadError as ShellLoadError, LoadingRows, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { errorWordsOf, isForbidden } from '../model/errors';

export function LoadError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }): ReactNode {
  return (
    <ShellLoadError
      messageId={errorWordsOf(error).id}
      retryId="finance.retry"
      onRetry={isForbidden(error) ? undefined : onRetry}
    />
  );
}

interface Answer<T> {
  readonly data: T | undefined;
  readonly error: unknown;
  readonly isError: boolean;
  readonly refetch: () => unknown;
}

export function Loaded<T>({
  answer,
  children,
}: {
  readonly answer: Answer<T>;
  readonly children: (data: T) => ReactNode;
}): ReactNode {
  if (answer.data !== undefined) return children(answer.data);
  if (answer.isError) return <LoadError error={answer.error} onRetry={() => void answer.refetch()} />;
  return <LoadingRows labelId="finance.loading" />;
}

interface MoreProps {
  readonly pages: {
    readonly hasNextPage: boolean;
    readonly isFetchingNextPage: boolean;
    readonly isFetchNextPageError: boolean;
    readonly error: unknown;
    readonly fetchNextPage: () => unknown;
  };
}

export function ShowMore({ pages }: MoreProps): ReactNode {
  const { i18n } = useLingui();
  if (pages.isFetchNextPageError) return <LoadError error={pages.error} onRetry={() => void pages.fetchNextPage()} />;
  if (!pages.hasNextPage) return null;
  return (
    <div>
      <TapButton
        variant="outline"
        disabled={pages.isFetchingNextPage}
        aria-busy={pages.isFetchingNextPage}
        onClick={() => void pages.fetchNextPage()}
      >
        {i18n._('finance.show-more')}
      </TapButton>
    </div>
  );
}

export function Section({ titleId, note, actions, children }: SectionProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <section aria-label={i18n._(titleId)} className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {i18n._(titleId)}
          {note !== undefined && <> · {note}</>}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

interface SectionProps {
  readonly titleId: string;
  readonly note?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

interface NothingHereProps {
  readonly titleId: string;
  readonly onClear?: () => void;
}

export function NothingHere({ titleId, onClear }: NothingHereProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-3 py-4">
      <p className="text-sm">{i18n._(titleId)}</p>
      {onClear !== undefined && (
        <TapButton variant="outline" onClick={onClear}>
          {i18n._('finance.clear-filters')}
        </TapButton>
      )}
    </div>
  );
}

export function Quiet({ id }: { readonly id: string }): ReactNode {
  const { i18n } = useLingui();
  return <p className="text-muted-foreground text-sm">{i18n._(id)}</p>;
}
