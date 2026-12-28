import { LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { BulkStatusResult } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, RadioGroup, RadioGroupItem } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { BULK_DIALOG_TEST_ID, BULK_SUMMARY_TEST_ID } from '../constants';
import { useBulkStock } from '../hooks/use-bulk-stock';
import { useBulkStatus } from '../hooks/use-bulk-status';
import { errorMessageIdOf } from '../model/api-error';
import {
  BULK_BUILT_IN_TARGETS,
  BULK_CANCEL_STATUS,
  BULK_CONFIRM_STATUS,
  bulkSummaryOf,
  type BulkWarned,
} from '../model/bulk-status';
import type { OrderRowView } from '../model/order-row-view';
import { ActionDialog } from './action-dialog';
import { BulkStockWarning } from './bulk-stock-warning';
import { CancelReasonFields, useCancelForm } from './cancel-reason-fields';
import { OrderLabel } from './order-label';
import type { StatusChoice } from './row-actions';

interface BulkStatusDialogProps {
  readonly scope: StoreScope | null;
  /** The ticked orders. */
  readonly rows: readonly OrderRowView[];
  /** The business's active custom order statuses. */
  readonly statuses: readonly StatusChoice[];
  /** Called when the dialog closes after a change, with the orders that were refused (to keep them ticked). */
  readonly onDone: (refusedIds: readonly string[]) => void;
  readonly onClose: () => void;
}

interface TargetChoiceProps {
  readonly statuses: readonly StatusChoice[];
  readonly value: string | undefined;
  readonly onChange: (status: string) => void;
}

/** The status to move the orders to: Confirmed, Cancelled, or one of the business's own. */
function TargetChoice({ statuses, value, onChange }: TargetChoiceProps): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  const targets = [
    ...BULK_BUILT_IN_TARGETS.map(({ status, labelId }) => ({ key: status, status, label: i18n._(labelId) })),
    ...statuses.map(({ id, name }) => ({ key: `custom-${id}`, status: name, label: name })),
  ];
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{i18n._('order-ops.bulk-target')}</legend>
      <RadioGroup value={value ?? ''} onValueChange={onChange}>
        {targets.map(({ key, status, label }) => (
          <div key={key} className="flex min-h-8 items-center gap-2">
            <RadioGroupItem id={`${baseId}-${key}`} value={status} />
            <Label htmlFor={`${baseId}-${key}`} className="font-normal">
              <bdi>{label}</bdi>
            </Label>
          </div>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

function OrdersUnder({ titleId, ids, rows }: BulkWarned & Pick<BulkStatusDialogProps, 'rows'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1 text-sm">
      <p>{i18n._(titleId)}</p>
      <ul className="list-disc ps-5">
        {rows
          .filter(({ id }) => ids.includes(id))
          .map((row) => (
            <li key={row.id}>
              <OrderLabel row={row} />
            </li>
          ))}
      </ul>
    </div>
  );
}

/** What the change did: "n changed, m refused", and each refused order with why. */
function BulkSummary({
  results,
  rows,
}: {
  readonly results: readonly BulkStatusResult[];
  readonly rows: readonly OrderRowView[];
}): ReactNode {
  const { i18n } = useLingui();
  const summary = bulkSummaryOf(results);
  const numberOf = (id: string): string | null => rows.find((row) => row.id === id)?.number ?? null;
  return (
    <div data-testid={BULK_SUMMARY_TEST_ID} className="grid gap-3" role="status">
      <p className="text-sm font-medium">
        {i18n._('order-ops.bulk-result', { changed: summary.changed, refused: summary.refused.length })}
      </p>
      {summary.warned.map((warned) => (
        <OrdersUnder key={warned.titleId} {...warned} rows={rows} />
      ))}
      {summary.refused.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {summary.refused.map(({ id, code }) => (
            <li key={id}>
              <LtrRun>{numberOf(id) ?? id}</LtrRun>
              {': '}
              {i18n._(errorMessageIdOf({ code }))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The dialog's choice of target and the change it sends: a cancel carries the reason and note the policy needs. */
function useBulkChange(scope: StoreScope | null, rows: readonly OrderRowView[]) {
  const bulk = useBulkStatus(scope);
  const cancelForm = useCancelForm(scope);
  const [target, setTarget] = useState<string>();
  const cancelling = target === BULK_CANCEL_STATUS;
  const ids = rows.map((row) => row.id);
  const stock = useBulkStock(scope, ids, target === BULK_CONFIRM_STATUS && bulk.data === undefined);
  return {
    bulk,
    cancelForm,
    target,
    setTarget,
    cancelling,
    stock,
    incomplete: target === undefined || stock.isChecking || (cancelling && cancelForm.missing),
    apply: (): void => {
      if (target === undefined) return;
      bulk.mutate({
        ids,
        status: target,
        cancelReasonId: cancelling ? cancelForm.chosen?.id : undefined,
        note: cancelling ? cancelForm.noteToSend : undefined,
      });
    },
  };
}

/**
 * Moves the ticked orders to one status, order by order on the server. The answer is shown as it came: how many
 * changed and, for each refused order, its reason, so a partial change is never read as a full one.
 */
export function BulkStatusDialog({ scope, rows, statuses, onDone, onClose }: BulkStatusDialogProps): ReactNode {
  const { i18n } = useLingui();
  const change = useBulkChange(scope, rows);
  const results = change.bulk.data;
  const close = (): void => {
    if (results !== undefined) onDone(bulkSummaryOf(results).refused.map(({ id }) => id));
    onClose();
  };
  return (
    <ActionDialog
      testId={BULK_DIALOG_TEST_ID}
      title={i18n._('order-ops.bulk-change-status')}
      description={i18n._('order-ops.bulk-selected', { count: rows.length })}
      closeLabel={i18n._(results === undefined ? 'order-ops.cancel' : 'order-ops.bulk-done')}
      submit={
        results === undefined
          ? {
              label: i18n._('order-ops.bulk-apply'),
              disabled: change.incomplete,
              pending: change.bulk.isPending,
              onSubmit: change.apply,
            }
          : undefined
      }
      onClose={close}
    >
      {results === undefined ? (
        <>
          <TargetChoice statuses={statuses} value={change.target} onChange={change.setTarget} />
          {change.target === BULK_CONFIRM_STATUS && <BulkStockWarning rows={rows} stock={change.stock} />}
          {change.cancelling && <CancelReasonFields form={change.cancelForm} />}
        </>
      ) : (
        <BulkSummary results={results} rows={rows} />
      )}
    </ActionDialog>
  );
}
