import type { OrderListTab } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, EmptyState, Skeleton } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ORDERS_EMPTY_TEST_ID, ORDERS_ERROR_TEST_ID } from '../constants';
import { OrdersApiError } from '../api';

const SKELETON_ROWS = [0, 1, 2, 3, 4];
const FORBIDDEN_STATUS = 403;

/** What each tab says when it holds nothing: the tab's own question answered ("Nothing to confirm right now"). */
const EMPTY_MESSAGE_IDS: Readonly<Record<OrderListTab, { readonly title: string; readonly body: string }>> = {
  all: { title: 'order-ops.empty-all-title', body: 'order-ops.empty-all-body' },
  'to-confirm': { title: 'order-ops.empty-to-confirm-title', body: 'order-ops.empty-to-confirm-body' },
  callbacks: { title: 'order-ops.empty-callbacks-title', body: 'order-ops.empty-callbacks-body' },
  ready: { title: 'order-ops.empty-ready-title', body: 'order-ops.empty-ready-body' },
};

/** A list that is loading for the first time: placeholder rows, announced once to screen readers. */
export function LoadingRows(): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" className="grid gap-2">
      <span className="sr-only">{i18n._('order-ops.loading')}</span>
      {SKELETON_ROWS.map((row) => (
        <Skeleton key={row} className="h-16 w-full" />
      ))}
    </div>
  );
}

/** A read that failed: what happened, and a retry. */
export function LoadError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }): ReactNode {
  const { i18n } = useLingui();
  const forbidden = error instanceof OrdersApiError && error.status === FORBIDDEN_STATUS;
  return (
    <div role="alert" data-testid={ORDERS_ERROR_TEST_ID} className="grid justify-items-start gap-2 py-4 text-sm">
      <p>{i18n._(forbidden ? 'order-ops.list-forbidden' : 'order-ops.list-error')}</p>
      {!forbidden && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {i18n._('order-ops.retry')}
        </Button>
      )}
    </div>
  );
}

interface EmptyListProps {
  readonly tab: OrderListTab;
  /** Whether search or a filter narrows the tab. */
  readonly narrowed: boolean;
  readonly onClear: () => void;
}

/** No rows: the tab's own copy, or, when search or filters narrow it, "No orders match" with the way out. */
export function EmptyList({ tab, narrowed, onClear }: EmptyListProps): ReactNode {
  const { i18n } = useLingui();
  const ids = narrowed
    ? { title: 'order-ops.no-match-title', body: 'order-ops.no-match-body' }
    : EMPTY_MESSAGE_IDS[tab];
  return (
    <div data-testid={ORDERS_EMPTY_TEST_ID} className="grid justify-items-center gap-3">
      <EmptyState title={i18n._(ids.title)} description={i18n._(ids.body)} />
      {narrowed && (
        <Button variant="outline" size="sm" onClick={onClear}>
          {i18n._('order-ops.clear-filters')}
        </Button>
      )}
    </div>
  );
}
