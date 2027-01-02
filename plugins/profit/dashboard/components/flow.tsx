import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { flowTextOf } from '../model/report-view';

export function Flow({ amount }: { readonly amount: number }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="whitespace-nowrap tabular-nums">
      <LtrRun>{flowTextOf(amount, i18n.locale)}</LtrRun>
    </span>
  );
}

export function Percent({ percent }: { readonly percent: number }): ReactNode {
  return (
    <span className="tabular-nums">
      <LtrRun>{`${String(Math.abs(percent))}%`}</LtrRun>
    </span>
  );
}

export const BELOW_ZERO = { plus: '', minus: 'profit.below-zero-by', none: '' } as const;
export const PROFIT_OR_LOSS = { plus: '', minus: 'profit.loss', none: '' } as const;
