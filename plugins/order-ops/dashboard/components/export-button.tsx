import { type StoreScope, useActiveStore } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderListQuery } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { EXPORT_BUTTON_TEST_ID, VIEW_ALL_KEY } from '../constants';
import type { OrderListRowDto } from '../dto';
import { ExportDialog } from './export-dialog';

interface ExportButtonProps {
  readonly scope: StoreScope | null;
  readonly query: OrderListQuery;
  /** The rows the page shows: a "This page" export names their ids. */
  readonly rows: readonly OrderListRowDto[] | undefined;
  /** The caller's keys on the store: an export needs `orders.view-all`, so it is staff-only (D4209). */
  readonly held: ReadonlySet<string>;
}

/** "Export" in the toolbar and its dialog; absent for a caller who may not export. */
export function ExportButton({ scope, query, rows, held }: ExportButtonProps): ReactNode {
  const { i18n } = useLingui();
  const storeName = useActiveStore()?.name;
  const [open, setOpen] = useState(false);
  if (!held.has(VIEW_ALL_KEY) || scope === null || storeName === undefined) return null;
  return (
    <>
      <Button
        variant="outline"
        data-testid={EXPORT_BUTTON_TEST_ID}
        onClick={() => {
          setOpen(true);
        }}
      >
        {i18n._('order-ops.export')}
      </Button>
      {open && (
        <ExportDialog
          scope={scope}
          storeName={storeName}
          query={query}
          pageIds={(rows ?? []).map((row) => row.id)}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
