import { Section, SignedMoney } from '@cod/plugin-merchant-shell/shell-api';
import type { Figure, Pnl, PnlGroup, PnlPart } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PROFIT_GROUP_TEST_ID } from '../constants';
import { barWidthOf, categoryNameOf, GROUP_IDS, LINE_IDS, partsShown, waterfallOf } from '../model/report-view';
import { Flow, Percent, PROFIT_OR_LOSS } from './flow';

const ROW = 'grid w-full grid-cols-[minmax(0,1fr)_auto_3rem] items-baseline gap-x-3 gap-y-1 py-2';

function Share({ percent }: Pick<Figure, 'percent'>): ReactNode {
  return (
    <span className="text-muted-foreground text-end text-sm">{percent !== null && <Percent percent={percent} />}</span>
  );
}

function Bar({ percent, isAdding }: Pick<Figure, 'percent'> & { readonly isAdding: boolean }): ReactNode {
  return (
    <span aria-hidden="true" className="bg-muted col-span-3 block h-2 overflow-hidden rounded-full">
      <span
        className={`block h-full rounded-full ${isAdding ? 'bg-brand' : 'bg-chart-5'}`}
        style={{ inlineSize: `${String(barWidthOf(percent))}%` }}
      />
    </span>
  );
}

function Parts({ parts }: { readonly parts: readonly PnlPart[] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul className="grid gap-2 border-s ps-3 pb-3 text-sm">
      {parts.map(({ line, amount, categories = [] }) => (
        <li key={line} className="grid gap-1">
          <span className="flex flex-wrap justify-between gap-x-3">
            {i18n._(LINE_IDS[line])} <Flow amount={amount} />
          </span>
          {categories.length > 0 && (
            <ul className="text-muted-foreground grid gap-1 ps-3">
              {categories.map((category) => (
                <li key={category.key} className="flex flex-wrap justify-between gap-x-3">
                  {categoryNameOf(line, category.key, i18n.locale)} <Flow amount={category.amount} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function GroupRow({ group }: { readonly group: PnlGroup }): ReactNode {
  const { i18n } = useLingui();
  const parts = partsShown(group);
  const row = (
    <>
      <span className={parts.length === 0 ? '' : 'underline underline-offset-2'}>{i18n._(GROUP_IDS[group.key])}</span>
      <Flow amount={group.amount} />
      <Share percent={group.percent} />
      <Bar percent={group.percent} isAdding={group.amount > 0} />
    </>
  );
  return (
    <li data-testid={PROFIT_GROUP_TEST_ID} className="border-b">
      {parts.length === 0 ? (
        <div className={ROW}>{row}</div>
      ) : (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2">
            <span className={ROW}>{row}</span>
          </summary>
          <Parts parts={parts} />
        </details>
      )}
    </li>
  );
}

function TotalRow({ labelId, figure }: { readonly labelId: string; readonly figure: Figure }): ReactNode {
  const { i18n } = useLingui();
  return (
    <li data-testid={PROFIT_GROUP_TEST_ID} className={`${ROW} border-b font-semibold`}>
      <span>{i18n._(labelId)}</span>
      <SignedMoney amount={figure.amount} words={PROFIT_OR_LOSS} />
      <Share percent={figure.percent} />
    </li>
  );
}

export function Waterfall({ report }: { readonly report: Pnl }): ReactNode {
  const { i18n } = useLingui();
  const { toGross, toNet } = waterfallOf(report.groups);
  return (
    <Section titleId="profit.waterfall">
      <p className="text-muted-foreground text-sm">{i18n._('profit.percent-note')}</p>
      <ol className="bg-card grid grid-cols-1 rounded-lg border px-3 @xl:px-4">
        {toGross.map((group) => (
          <GroupRow key={group.key} group={group} />
        ))}
        <TotalRow labelId="profit.gross" figure={report.grossProfit} />
        {toNet.map((group) => (
          <GroupRow key={group.key} group={group} />
        ))}
        <TotalRow labelId={report.missingCount > 0 ? 'profit.net-at-most' : 'profit.net'} figure={report.netProfit} />
      </ol>
    </Section>
  );
}
