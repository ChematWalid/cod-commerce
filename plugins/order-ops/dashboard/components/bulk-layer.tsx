import { DispatchDialogSlot, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { DISPATCH_KEY, ORDER_COUNTS_QUERY_KEY, ORDER_LIST_QUERY_KEY } from '../constants';
import { canAssignOf } from '../model/assign';
import type { OrderRowView } from '../model/order-row-view';
import { AssignDialog } from './assign-dialog';
import { BulkBar } from './bulk-bar';
import { BulkStatusDialog } from './bulk-status-dialog';
import type { StatusChoice } from './row-actions';

interface BulkLayerProps {
  readonly scope: StoreScope | null;
  /** The ticked orders. */
  readonly rows: readonly OrderRowView[];
  readonly statuses: readonly StatusChoice[];
  /** The caller's keys on the store: Assign is offered to those who may hand orders over. */
  readonly held: ReadonlySet<string>;
  /** Keeps only these ticked; called after a change with the orders it refused. */
  readonly onKeepOnly: (ids: readonly string[]) => void;
  readonly onClear: () => void;
}

/** The orders a dialog was opened for, and which dialog. */
interface OpenDialog {
  readonly kind: 'status' | 'assign' | 'dispatch';
  readonly rows: readonly OrderRowView[];
}

type BulkDialogProps = Pick<BulkLayerProps, 'scope' | 'statuses' | 'onKeepOnly'> & {
  readonly dialog: OpenDialog;
  readonly onDispatched: (notDispatched: readonly string[]) => void;
  readonly onClose: () => void;
};

/** The dialog the bar opened, for the orders it was opened for. */
function BulkDialog({ scope, statuses, dialog, onKeepOnly, onDispatched, onClose }: BulkDialogProps): ReactNode {
  const orderIds = dialog.rows.map((row) => row.id);
  if (dialog.kind === 'dispatch') {
    return (
      <DispatchDialogSlot
        scope={scope}
        orderIds={orderIds}
        numbers={Object.fromEntries(dialog.rows.map(({ id, number }) => [id, number]))}
        onClose={onDispatched}
      />
    );
  }
  if (dialog.kind === 'assign') {
    return <AssignDialog scope={scope} orderIds={orderIds} onDone={onKeepOnly} onClose={onClose} />;
  }
  return (
    <BulkStatusDialog scope={scope} rows={dialog.rows} statuses={statuses} onDone={onKeepOnly} onClose={onClose} />
  );
}

/** The bulk bar while anything is ticked, and the change-status, assign or dispatch dialog it opens. */
export function BulkLayer({ scope, rows, statuses, held, onKeepOnly, onClear }: BulkLayerProps): ReactNode {
  // The dialog keeps the orders it was opened for: the list refetches under it once some have changed.
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const close = (): void => {
    setDialog(null);
  };
  const queryClient = useQueryClient();
  const dispatched = (notDispatched: readonly string[]): void => {
    void queryClient.invalidateQueries({ queryKey: ORDER_LIST_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: ORDER_COUNTS_QUERY_KEY });
    onKeepOnly(notDispatched);
    close();
  };
  if (rows.length === 0 && dialog === null) return null;
  return (
    <>
      {rows.length > 0 && (
        <BulkBar
          count={rows.length}
          canAssign={canAssignOf(held)}
          canDispatch={held.has(DISPATCH_KEY)}
          onDispatch={() => {
            setDialog({ kind: 'dispatch', rows });
          }}
          onChangeStatus={() => {
            setDialog({ kind: 'status', rows });
          }}
          onAssign={() => {
            setDialog({ kind: 'assign', rows });
          }}
          onClear={onClear}
        />
      )}
      {dialog !== null && (
        <BulkDialog {...{ scope, statuses, onKeepOnly }} dialog={dialog} onDispatched={dispatched} onClose={close} />
      )}
    </>
  );
}
