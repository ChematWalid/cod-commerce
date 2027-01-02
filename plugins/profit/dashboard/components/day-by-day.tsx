import { Day, LtrRun, Money, Quiet, Section, SignedMoney, useFormats } from '@cod/plugin-merchant-shell/shell-api';
import { formatDzdAmount, isolateLtr, type PnlDay } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { PROFIT_CHART_TEST_ID } from '../constants';
import {
  CHART_HEIGHT,
  CHART_WIDTH,
  type ChartStep,
  dayChartOf,
  hasMovement,
  isPerWeek,
  stepsOf,
} from '../model/day-chart';
import { flowTextOf } from '../model/report-view';
import { PROFIT_OR_LOSS } from './flow';

const COSTS_DASH = '8 5';
const LTR = { direction: 'ltr' } as const;
const COSTS_WORDS = { plus: '', minus: 'profit.below-zero-by', none: '' } as const;

interface StepsProps {
  readonly steps: readonly ChartStep[];
}

function StepName({ step: { from, to } }: { readonly step: ChartStep }): ReactNode {
  return (
    <>
      <Day at={from} />
      {from !== to && (
        <>
          {' – '}
          <Day at={to} />
        </>
      )}
    </>
  );
}

function SeriesNames(): ReactNode {
  const { i18n } = useLingui();
  const series = [
    { labelId: 'profit.series-collected', className: 'stroke-brand' },
    { labelId: 'profit.series-costs', className: 'stroke-chart-5', dash: COSTS_DASH },
  ] as const;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {series.map(({ labelId, className, ...line }) => (
        <li key={labelId} className="flex items-center gap-2">
          <svg aria-hidden="true" width="32" height="4" className={className}>
            <line
              x1="0"
              y1="2"
              x2="32"
              y2="2"
              strokeWidth="3"
              strokeDasharray={'dash' in line ? line.dash : undefined}
            />
          </svg>
          {i18n._(labelId)}
        </li>
      ))}
    </ul>
  );
}

function StepHints({ steps }: StepsProps): ReactNode {
  const { i18n } = useLingui();
  const { money, day } = useFormats();
  const width = CHART_WIDTH / steps.length;
  const costsOf = (amount: number): string =>
    amount < 0 ? isolateLtr(flowTextOf(amount, i18n.locale)) : money(amount);
  return steps.map(({ from, to, collected, costs }, at) => (
    <rect key={from} x={at * width} y="0" width={width} height={CHART_HEIGHT} fill="transparent">
      <title>
        {i18n._('profit.chart-hint', {
          days: from === to ? day(from) : `${day(from)} – ${day(to)}`,
          ...{ collected: money(collected), costs: costsOf(costs) },
        })}
      </title>
    </rect>
  ));
}

function Lines({ steps }: StepsProps): ReactNode {
  const { i18n } = useLingui();
  const { highest, lowest, zeroAt, collected, costs } = dayChartOf(steps);
  const line = { fill: 'none', strokeWidth: 2, strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' } as const;
  return (
    <div dir="ltr" style={LTR} className="text-muted-foreground grid gap-1 text-xs tabular-nums">
      <LtrRun>{formatDzdAmount(highest, i18n.locale)}</LtrRun>
      <svg
        role="img"
        aria-label={i18n._('profit.chart-label')}
        viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
        preserveAspectRatio="none"
        className="h-48 w-full overflow-visible"
      >
        <line
          x1="0"
          x2={CHART_WIDTH}
          y1={zeroAt}
          y2={zeroAt}
          {...line}
          strokeWidth={1}
          className="stroke-control-border"
        />
        <polyline points={costs} {...line} strokeDasharray={COSTS_DASH} className="stroke-chart-5" />
        <polyline points={collected} {...line} className="stroke-brand" />
        <StepHints steps={steps} />
      </svg>
      {lowest < 0 && <LtrRun>{flowTextOf(lowest, i18n.locale)}</LtrRun>}
    </div>
  );
}

function FirstAndLast({ steps }: StepsProps): ReactNode {
  const [first, last] = [steps[0], steps.at(-1)];
  if (first === undefined || last === undefined) return null;
  return (
    <p dir="ltr" style={LTR} className="text-muted-foreground flex justify-between gap-3 text-xs">
      <bdi>
        <Day at={first.from} />
      </bdi>
      <bdi>
        <Day at={last.to} />
      </bdi>
    </p>
  );
}

function StepRow({ step }: { readonly step: ChartStep }): ReactNode {
  return (
    <TableRow>
      <TableCell>
        <StepName step={step} />
      </TableCell>
      <TableCell className="text-end">
        <Money amount={step.collected} />
      </TableCell>
      <TableCell className="text-end">
        <SignedMoney amount={step.costs} words={COSTS_WORDS} />
      </TableCell>
      <TableCell className="text-end">
        <SignedMoney amount={step.net} words={PROFIT_OR_LOSS} />
      </TableCell>
    </TableRow>
  );
}

function Numbers({ steps, stepId }: StepsProps & { readonly stepId: string }): ReactNode {
  const { i18n } = useLingui();
  const heads = [stepId, 'profit.series-collected', 'profit.series-costs', 'profit.net'];
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-2">
        {i18n._('profit.see-numbers')}
      </summary>
      <div
        tabIndex={0}
        role="group"
        aria-label={i18n._('profit.chart-label')}
        className="relative max-h-96 overflow-auto"
      >
        <Table aria-label={i18n._('profit.chart-label')}>
          <TableHeader>
            <TableRow>
              {heads.map((id, at) => (
                <TableHead key={id} className={at === 0 ? 'text-start' : 'text-end'}>
                  {i18n._(id)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {steps.map((step) => (
              <StepRow key={step.from} step={step} />
            ))}
          </TableBody>
        </Table>
      </div>
    </details>
  );
}

export function DayByDay({ series }: { readonly series: readonly PnlDay[] }): ReactNode {
  const { i18n } = useLingui();
  const steps = stepsOf(series);
  const perWeek = isPerWeek(series);
  if (steps.length < 2) return null;
  return (
    <Section titleId={perWeek ? 'profit.week-by-week' : 'profit.day-by-day'}>
      {hasMovement(steps) ? (
        <div
          data-testid={PROFIT_CHART_TEST_ID}
          className="bg-card grid grid-cols-1 gap-3 rounded-lg border p-3 @xl:p-4"
        >
          <SeriesNames />
          <div className="grid grid-cols-1 gap-1">
            <Lines steps={steps} />
            <FirstAndLast steps={steps} />
          </div>
          <p className="text-muted-foreground text-sm">{i18n._('profit.costs-note')}</p>
          <Numbers steps={steps} stepId={perWeek ? 'profit.week' : 'profit.day'} />
        </div>
      ) : (
        <Quiet id="profit.nothing-moved" />
      )}
    </Section>
  );
}
