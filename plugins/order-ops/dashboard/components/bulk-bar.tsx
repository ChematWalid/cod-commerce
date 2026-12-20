import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { BULK_ASSIGN_TEST_ID, BULK_BAR_TEST_ID, BULK_DISPATCH_TEST_ID, BULK_STATUS_TEST_ID } from '../constants';
import { fitsBulk } from '../model/bulk-status';

interface BulkBarProps {
  readonly count: number;
  /** Whether the caller may hand orders over (`orders.edit` and `orders.view-all`); without it Assign is absent. */
  readonly canAssign: boolean;
  readonly onChangeStatus: () => void;
  readonly onAssign: () => void;
  readonly onClear: () => void;
}

interface UnavailableProps {
  readonly labelId: string;
  readonly reasonId: string;
  readonly testId: string;
}

/**
 * A button that is not available yet. It is `aria-disabled`, not `disabled`, so it stays in the tab order and a
 * screen reader finds it with its reason, which is also written out for everyone (D4211).
 */
function UnavailableAction({ labelId, reasonId, testId }: UnavailableProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1">
      <Button
        variant="outline"
        size="sm"
        aria-disabled="true"
        aria-describedby={`${testId}-reason`}
        data-testid={testId}
        className="opacity-60"
      >
        {i18n._(labelId)}
      </Button>
      <span id={`${testId}-reason`} className="text-muted-foreground max-w-48 text-xs">
        {i18n._(reasonId)}
      </span>
    </div>
  );
}

/**
 * What an agent can do with the ticked orders. The count is announced as it changes. Dispatch (P5.S1) is shown with
 * the reason it cannot be used yet, so nobody looks for it in vain.
 */
export function BulkBar({ count, canAssign, onChangeStatus, onAssign, onClear }: BulkBarProps): ReactNode {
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
      <UnavailableAction
        labelId="order-ops.bulk-dispatch"
        reasonId="order-ops.bulk-dispatch-reason"
        testId={BULK_DISPATCH_TEST_ID}
      />
      <Button variant="ghost" size="sm" onClick={onClear}>
        {i18n._('order-ops.bulk-clear')}
      </Button>
    </section>
  );
}
