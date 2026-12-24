import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { EXCHANGE_MONEY_TEST_ID } from '../constants';
import { exchangeMoneyLinesOf, type ExchangeMoneyView } from '../model/exchange-money';
import { Money } from './atoms';

/** An exchange's credit and what is collected or owed, the same on the form and on the order's page. */
export function ExchangeMoneyList({ money }: { readonly money: ExchangeMoneyView }): ReactNode {
  const { i18n } = useLingui();
  const { rows, noteId } = exchangeMoneyLinesOf(money);
  return (
    <div data-testid={EXCHANGE_MONEY_TEST_ID} className="grid gap-2">
      <dl className="grid gap-2">
        {rows.map((row) => (
          <div key={row.labelId} className="flex items-center justify-between gap-3 text-sm">
            <dt>{i18n._(row.labelId)}</dt>
            <dd className="font-medium">
              <Money amount={row.amount} />
            </dd>
          </div>
        ))}
      </dl>
      {noteId !== null && <p className="text-muted-foreground text-sm text-pretty">{i18n._(noteId)}</p>}
    </div>
  );
}
