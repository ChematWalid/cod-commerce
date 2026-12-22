import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { BULK_ASSIGN_TEST_ID, BULK_BAR_TEST_ID, BULK_DISPATCH_TEST_ID, BULK_STATUS_TEST_ID } from '../constants';
import { fitsBulk } from '../model/bulk-status';

interface BulkBarProps {
  readonly count: number;
  /** Whether the caller may hand orders over (`orders.edit` and `orders.view-all`); without it Assign is absent. */
  readonly canAssign: boolean;
  /** Whether the caller holds `orders.dispatch`; without it Dispatch is absent. */
  readonly canDispatch: boolean;
  readonly onDispatch: () => void;
  readonly onChangeStatus: () => void;
  readonly onAssign: () => void;
  readonly onClear: () => void;
}

/**
 * What an agent can do with the ticked orders. The count is announced as it changes.
 */
export function BulkBar(props: BulkBarProps): ReactNode {
  const { count, canAssign, canDispatch, onChangeStatus, onAssign, onDispatch, onClear } = props;
  const { i18n } = useLingui();
  const fits = fitsBulk(count);
  return (
    <section
      aria-label={i18n._('order-ops.bulk-actions')}
      data-testid={BULK_BAR_TEST_ID}
      className="bg-card sticky bottom-4 z-10 flex flex-wrap items-start gap-3 rounded-lg border p-3 shadow-md"
    >
      <p role="status" className="min-h-8 content-center text-sm font-medium">
        {i18n._('order-ops.bulk-selected', { count })}
      </p>
      <div className="grid gap-1">
        <Button size="sm" data-testid={BULK_STATUS_TEST_ID} disabled={!fits} onClick={onChangeStatus}>
          {i18n._('order-ops.bulk-change-status')}
        </Button>
        {!fits && <span className="text-muted-foreground max-w-48 text-xs">{i18n._('order-ops.bulk-too-many')}</span>}
      </div>
      {canAssign && (
        <Button size="sm" variant="outline" data-testid={BULK_ASSIGN_TEST_ID} disabled={!fits} onClick={onAssign}>
          {i18n._('order-ops.bulk-assign')}
        </Button>
      )}
      {canDispatch && (
        <Button size="sm" variant="outline" data-testid={BULK_DISPATCH_TEST_ID} disabled={!fits} onClick={onDispatch}>
          {i18n._('order-ops.bulk-dispatch')}
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={onClear}>
        {i18n._('order-ops.bulk-clear')}
      </Button>
    </section>
  );
}
