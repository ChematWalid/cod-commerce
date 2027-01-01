import { Fact, LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { formatDzdAmount, type StudyResults } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { RESULTS_TEST_ID } from '../constants';
import { formatDecimal } from '../model/format';

export function Money({ amount }: { readonly amount: number | null }): ReactNode {
  const { i18n } = useLingui();
  if (amount === null) return i18n._('simulator.not-available');
  return <bdi>{formatDzdAmount(amount, i18n.locale)}</bdi>;
}

function Count({ value }: { readonly value: number }): ReactNode {
  const { i18n } = useLingui();
  return <LtrRun>{formatDecimal(value, i18n.locale)}</LtrRun>;
}

function Usd({ amount }: { readonly amount: number | null }): ReactNode {
  const { i18n } = useLingui();
  if (amount === null) return i18n._('simulator.not-available');
  return <bdi>{i18n._('simulator.usd-amount', { amount: formatDecimal(amount, i18n.locale) })}</bdi>;
}

function ResultFacts({ results }: { readonly results: StudyResults }): ReactNode {
  return (
    <dl className="grid grid-cols-2 gap-3">
      <Fact labelId="simulator.result-profit-day">
        <Money amount={results.profitPerDay} />
      </Fact>
      <Fact labelId="simulator.result-profit-delivered">
        <Money amount={results.profitPerDelivered} />
      </Fact>
      <Fact labelId="simulator.result-profit-order">
        <Money amount={results.profitPerOrder} />
      </Fact>
      <Fact labelId="simulator.result-cost-delivered">
        <Money amount={results.costPerDelivered} />
      </Fact>
      <Fact labelId="simulator.result-orders">
        <Count value={results.ordersPerDay} />
      </Fact>
      <Fact labelId="simulator.result-delivered">
        <Count value={results.deliveredPerDay} />
      </Fact>
      <Fact labelId="simulator.result-break-even">
        <Money amount={results.breakEvenAdCost} />
      </Fact>
      <Fact labelId="simulator.result-break-even-usd">
        <Usd amount={results.breakEvenAdCostUsd} />
      </Fact>
    </dl>
  );
}

export function StudyResultsPanel({ results }: { readonly results: StudyResults | null }): ReactNode {
  const { i18n } = useLingui();
  return (
    <section
      aria-live="polite"
      data-testid={RESULTS_TEST_ID}
      className="grid content-start gap-3 rounded-lg border p-4"
    >
      <h2 className="text-base font-semibold">{i18n._('simulator.results')}</h2>
      {results === null ? (
        <p className="text-muted-foreground text-sm">{i18n._('simulator.results-incomplete')}</p>
      ) : (
        <ResultFacts results={results} />
      )}
    </section>
  );
}
