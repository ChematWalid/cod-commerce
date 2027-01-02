import { type Column, Day, LtrRun, RowList, Section, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { type ExchangeRatesView, type ExchangeRateView, FINANCE_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { NothingHere, PagedList } from '../../components/list-states';
import { CURRENCY_IDS } from '../../components/money-fields';
import { RATE_TEST_ID } from '../../constants';
import { usePages } from '../../queries';
import { rateTextOf } from '../model/rate-form';
import { RateDialog } from './rate-dialog';
import type { CostsTabProps } from './tab-props';

function RateText({ rate: { currency, dzdPer100 } }: { readonly rate: ExchangeRateView }): ReactNode {
  const { i18n } = useLingui();
  const values = { currency: i18n._(CURRENCY_IDS[currency]), rate: rateTextOf(dzdPer100, i18n.locale) };
  return (
    <span className="font-medium tabular-nums">
      <LtrRun>{i18n._('finance.rate-line', values)}</LtrRun>
    </span>
  );
}

const COLUMNS: readonly [Column<ExchangeRateView>, ...Column<ExchangeRateView>[]] = [
  { labelId: 'finance.col-rate', cell: (rate) => <RateText rate={rate} /> },
  { labelId: 'finance.counts-from', cell: ({ validFrom }) => <Day at={validFrom} /> },
];

export function RatesTab({ scope, access }: CostsTabProps): ReactNode {
  const { i18n } = useLingui();
  const rates = usePages<ExchangeRatesView>(scope, FINANCE_ROUTES.exchangeRates);
  const [isSetting, setIsSetting] = useState(false);
  const set = (access.setsRates || access.correctsRates) && (
    <TapButton
      onClick={() => {
        setIsSetting(true);
      }}
    >
      {i18n._('finance.set-rate')}
    </TapButton>
  );
  return (
    <Section titleId="finance.tab-rates" actions={set}>
      <PagedList list={rates} empty={<NothingHere titleId="finance.rates-empty" />}>
        {(rows) => <RowList labelId="finance.tab-rates" testId={RATE_TEST_ID} rows={rows} columns={COLUMNS} />}
      </PagedList>
      {isSetting && (
        <RateDialog
          scope={scope}
          rates={rates.data?.pages.flatMap(({ rows }) => rows) ?? []}
          mayChangePast={access.correctsRates}
          onClose={() => {
            setIsSetting(false);
          }}
        />
      )}
    </Section>
  );
}
