import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode, useState } from 'react';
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
  readonly kind: 'status' | 'assign';
  readonly rows: readonly OrderRowView[];
}

/** The bulk bar while anything is ticked, and the change-status or assign dialog it opens. */
export function BulkLayer({ scope, rows, statuses, held, onKeepOnly, onClear }: BulkLayerProps): ReactNode {
  // The dialog keeps the orders it was opened for: the list refetches under it once some have changed.
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const close = (): void => {
    setDialog(null);
  };
  if (rows.length === 0 && dialog === null) return null;
  return (
    <>
      {rows.length > 0 && (
        <BulkBar
          count={rows.length}
          canAssign={canAssignOf(held)}
          onChangeStatus={() => {
            setDialog({ kind: 'status', rows });
          }}
          onAssign={() => {
            setDialog({ kind: 'assign', rows });
          }}
          onClear={onClear}
        />
      )}
      {dialog?.kind === 'status' && (
        <BulkStatusDialog scope={scope} rows={dialog.rows} statuses={statuses} onDone={onKeepOnly} onClose={close} />
      )}
      {dialog?.kind === 'assign' && (
        <AssignDialog scope={scope} orderIds={dialog.rows.map((row) => row.id)} onDone={onKeepOnly} onClose={close} />
      )}
    </>
  );
}
