import { LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { AssignResult } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { ASSIGN_DIALOG_TEST_ID, ASSIGN_SUMMARY_TEST_ID } from '../constants';
import { useAssignOrders } from '../hooks/use-assign-orders';
import { failureMessageIdOf } from '../hooks/use-settings-write';
import { assignBodyOf, assignTallyOf, isTargetRefused, OUTCOME_LABEL_IDS, shownOutcomesOf } from '../model/assign';
import { ActionDialog } from './action-dialog';
import { MemberPicker } from './member-picker';

interface AssignDialogProps {
  readonly scope: StoreScope | null;
  /** The orders to hand over (at most the bulk cap). */
  readonly orderIds: readonly string[];
  /** Called when the dialog closes after an assign, with the orders that were not assigned (to keep them ticked). */
  readonly onDone?: (retryIds: readonly string[]) => void;
  readonly onClose: () => void;
}

/** The result as it came: each outcome with its count, and why a refused or failed order is still where it was. */
function AssignSummary({ result }: { readonly result: AssignResult }): ReactNode {
  const { i18n } = useLingui();
  const tally = assignTallyOf(result);
  return (
    <div data-testid={ASSIGN_SUMMARY_TEST_ID} className="grid gap-2 text-sm">
      <ul className="grid gap-1">
        {shownOutcomesOf(tally).map((outcome) => (
          <li key={outcome} className="flex justify-between gap-3">
            <span>{i18n._(OUTCOME_LABEL_IDS[outcome])}</span>
            <LtrRun>{String(tally.counts[outcome])}</LtrRun>
          </li>
        ))}
      </ul>
      {tally.counts.refused > 0 && <p className="text-muted-foreground">{i18n._('order-ops.assign-refused-hint')}</p>}
      {tally.counts.failed > 0 && <p className="text-muted-foreground">{i18n._('order-ops.assign-failed-hint')}</p>}
    </div>
  );
}

/**
 * Hands the orders to one member, or takes the assignee off. The answer is shown per outcome, in a live region that
 * is on the page before the answer arrives so a screen reader announces it; a failed call is worded under the picker.
 */
export function AssignDialog({ scope, orderIds, onDone, onClose }: AssignDialogProps): ReactNode {
  const { i18n } = useLingui();
  const assign = useAssignOrders(scope);
  const [choice, setChoice] = useState<string>();
  const result = assign.data;
  const errorId = isTargetRefused(assign.error) ? 'order-ops.assign-target-refused' : failureMessageIdOf(assign.error);
  return (
    <ActionDialog
      testId={ASSIGN_DIALOG_TEST_ID}
      title={i18n._('order-ops.assign-title')}
      description={i18n._('order-ops.bulk-selected', { count: orderIds.length })}
      closeLabel={i18n._(result === undefined ? 'order-ops.cancel' : 'order-ops.bulk-done')}
      submit={
        result === undefined
          ? {
              label: i18n._('order-ops.bulk-assign'),
              disabled: choice === undefined,
              pending: assign.isPending,
              onSubmit: () => {
                if (choice !== undefined) assign.mutate(assignBodyOf(orderIds, choice));
              },
            }
          : undefined
      }
      onClose={() => {
        if (result !== undefined) onDone?.(assignTallyOf(result).retryIds);
        onClose();
      }}
    >
      {result === undefined && <MemberPicker scope={scope} value={choice} onChange={setChoice} />}
      {assign.isError && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._(errorId)}
        </p>
      )}
      <div role="status">{result !== undefined && <AssignSummary result={result} />}</div>
    </ActionDialog>
  );
}
