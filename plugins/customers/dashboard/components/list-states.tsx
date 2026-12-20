import { useLingui } from '@lingui/react';
import { Button, Skeleton } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { EMPTY_TEST_ID } from '../constants';
import { errorMessageIdOf } from '../model/errors';

const SKELETON_ROWS = [0, 1, 2, 3];

/** A list or page that is loading: placeholder rows, announced once to screen readers. */
export function LoadingRows(): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" aria-busy="true" className="grid gap-2">
      <span className="sr-only">{i18n._('customers.loading')}</span>
      {SKELETON_ROWS.map((row) => (
        <Skeleton key={row} className="h-14 w-full" />
      ))}
    </div>
  );
}

/** A read that failed: what happened, and a retry. */
export function LoadError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="grid justify-items-start gap-2 py-4 text-sm">
      <p>{i18n._(errorMessageIdOf(error))}</p>
      <Button variant="outline" onClick={onRetry}>
        {i18n._('customers.retry')}
      </Button>
    </div>
  );
}

/** No customer matches: says why, and offers to clear the narrowing when there is one. */
export function EmptyList({
  narrowed,
  onClear,
}: {
  readonly narrowed: boolean;
  readonly onClear: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={EMPTY_TEST_ID} className="grid justify-items-start gap-2 py-8 text-sm">
      <p>{i18n._(narrowed ? 'customers.empty-filtered' : 'customers.empty')}</p>
      {narrowed && (
        <Button variant="outline" onClick={onClear}>
          {i18n._('customers.clear-filters')}
        </Button>
      )}
    </div>
  );
}
