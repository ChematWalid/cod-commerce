import { useLingui } from '@lingui/react';
import { Button, Skeleton } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { errorMessageIdOf } from '../model/errors';

const SKELETON_ROWS = [0, 1, 2];

/** A block that is loading: placeholder rows, announced once to screen readers. */
export function LoadingRows(): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" aria-busy="true" className="grid gap-2">
      <span className="sr-only">{i18n._('distribution.loading')}</span>
      {SKELETON_ROWS.map((row) => (
        <Skeleton key={row} className="h-12 w-full" />
      ))}
    </div>
  );
}

/** A read that failed: what happened, and a retry. `messageId` overrides the wording of the refusal. */
export function LoadError(props: {
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly messageId?: string;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="grid justify-items-start gap-2 py-4 text-sm">
      <p>{i18n._(props.messageId ?? errorMessageIdOf(props.error))}</p>
      <Button variant="outline" size="sm" onClick={props.onRetry}>
        {i18n._('distribution.retry')}
      </Button>
    </div>
  );
}

/** A quiet sentence that explains why something is missing or off, for a caller who lacks a permission. */
export function Note({ messageId }: { readonly messageId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="note" className="bg-muted text-muted-foreground rounded-md border p-3 text-sm">
      {i18n._(messageId)}
    </p>
  );
}
