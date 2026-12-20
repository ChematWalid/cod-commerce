import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Money } from '../atoms';

/** The refusal of a save on a stale total, naming the fresh total the next save applies to (D4301). */
export function TotalChanged({ total }: { readonly total: number | null }): ReactNode {
  const { i18n } = useLingui();
  if (total === null) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {i18n._('order-ops.detail-total-changed')} <Money amount={total} />
    </p>
  );
}
