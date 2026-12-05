import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode, useState } from 'react';
import type { OrderRowView } from '../model/order-row-view';
import { BulkBar } from './bulk-bar';
import { BulkStatusDialog } from './bulk-status-dialog';
import type { StatusChoice } from './row-actions';

interface BulkLayerProps {
  readonly scope: StoreScope | null;
  /** The ticked orders. */
  readonly rows: readonly OrderRowView[];
  readonly statuses: readonly StatusChoice[];
  /** Keeps only these ticked; called after a change with the orders it refused. */
  readonly onKeepOnly: (ids: readonly string[]) => void;
  readonly onClear: () => void;
}

/** The bulk bar while anything is ticked, and the change-status dialog it opens. */
export function BulkLayer({ scope, rows, statuses, onKeepOnly, onClear }: BulkLayerProps): ReactNode {
  // The dialog keeps the orders it was opened for: the list refetches under it once some have changed.
  const [dialogRows, setDialogRows] = useState<readonly OrderRowView[] | null>(null);
  if (rows.length === 0 && dialogRows === null) return null;
  return (
    <>
      {rows.length > 0 && (
        <BulkBar
          count={rows.length}
          onChangeStatus={() => {
            setDialogRows(rows);
          }}
          onClear={onClear}
        />
      )}
      {dialogRows !== null && (
        <BulkStatusDialog
          scope={scope}
          rows={dialogRows}
          statuses={statuses}
          onDone={onKeepOnly}
          onClose={() => {
            setDialogRows(null);
          }}
        />
      )}
    </>
  );
}
