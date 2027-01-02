import { Day, useFormats } from '@cod/plugin-merchant-shell/shell-api';
import type { Pnl } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { NET_PROFIT_TEST_ID } from '../constants';
import { netSentenceIdOf } from '../model/report-view';
import { Flow } from './flow';

function SharedElsewhere({ amount }: { readonly amount: number }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p className="text-sm">
      {i18n._('profit.shared-elsewhere')} <Flow amount={amount} />
    </p>
  );
}

export function NetProfit({ report }: { readonly report: Pnl }): ReactNode {
  const { i18n } = useLingui();
  const { money } = useFormats();
  const { days, netProfit, missingCount, sharedElsewhere } = report;
  const amount = money(netProfit.amount);
  return (
    <section aria-label={i18n._('profit.net')} data-testid={NET_PROFIT_TEST_ID} className="grid grid-cols-1 gap-1">
      <h2 className="text-muted-foreground text-sm">
        {i18n._('profit.net')} · <Day at={days.from} />
        {days.from !== days.to && (
          <>
            {' – '}
            <Day at={days.to} />
          </>
        )}
      </h2>
      <p className="text-2xl font-semibold tabular-nums">
        {i18n._(netSentenceIdOf(netProfit.amount, missingCount), { amount })}
      </p>
      {missingCount > 0 && <p className="text-sm">{i18n._('profit.really-lower', { count: missingCount })}</p>}
      {sharedElsewhere !== null && sharedElsewhere !== 0 && <SharedElsewhere amount={sharedElsewhere} />}
    </section>
  );
}
