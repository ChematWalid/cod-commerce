import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderListQuery } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { EXPORT_BUTTON_TEST_ID } from '../constants';
import { ExportDialog } from './export-dialog';

interface ExportButtonProps {
  readonly scope: StoreScope | null;
  readonly storeName: string | undefined;
  readonly query: OrderListQuery;
  /** Whether the caller sees every order of the store (`orders.view-all`): an export is staff-only (D4209). */
  readonly allowed: boolean;
}

/** "Export" in the toolbar and its dialog; absent for a caller who may not export. */
export function ExportButton({ scope, storeName, query, allowed }: ExportButtonProps): ReactNode {
  const { i18n } = useLingui();
  const [open, setOpen] = useState(false);
  if (!allowed || scope === null || storeName === undefined) return null;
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
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
