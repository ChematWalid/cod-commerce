import { SignedMoney } from '@cod/plugin-merchant-shell/shell-api';
import type { PerDelivered, Rate } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PER_DELIVERED_IDS } from '../model/report-view';
import { Percent, PROFIT_OR_LOSS } from './flow';

export function PerDeliveredText({ per }: { readonly per: PerDelivered }): ReactNode {
  const { i18n } = useLingui();
  return per.state === 'known' ? (
    <SignedMoney amount={per.amount} words={PROFIT_OR_LOSS} />
  ) : (
    i18n._(PER_DELIVERED_IDS[per.state])
  );
}

export function DeliveredShare({ rate }: { readonly rate: Rate | null }): ReactNode {
  const { i18n } = useLingui();
  if (rate === null) return i18n._('profit.none-finished');
  return (
    <span className="grid gap-1">
      <Percent percent={rate.percent} />
      <span className="text-muted-foreground text-xs">
        {i18n._('profit.delivered-of', { count: rate.count, of: rate.of })}
      </span>
    </span>
  );
}

interface ProfitAmountProps {
  readonly amount: number;
  readonly isIncomplete?: boolean | undefined;
}

export function ProfitAmount({ amount, isIncomplete = false }: ProfitAmountProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="inline-block">
      <SignedMoney amount={amount} words={PROFIT_OR_LOSS} />
      {isIncomplete && <span className="text-muted-foreground mt-1 block text-xs">{i18n._('profit.incomplete')}</span>}
    </span>
  );
}
