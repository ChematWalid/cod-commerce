import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

export function ConfirmCheckStatus({ checking }: { readonly checking: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span role="status" className="text-muted-foreground text-xs">
      {checking ? i18n._('order-ops.stock-checking') : ''}
    </span>
  );
}
