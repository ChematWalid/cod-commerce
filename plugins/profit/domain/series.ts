import { daysAfter, type Pnl, type PnlDay, PROFIT_LINES, type ProfitLineKey } from '@cod/shared';
import type { ReportRow } from './report-facts';

const COLLECTED: ReadonlySet<ProfitLineKey> = new Set(
  PROFIT_LINES.filter(({ group }) => group === 'collected').map(({ key }) => key),
);

export const sumOf = (rows: readonly { readonly amount: number }[]): number =>
  rows.reduce((sum, { amount }) => sum + amount, 0);

function daysOf({ from, to }: Pnl['days']): readonly string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = daysAfter(day, 1)) days.push(day);
  return days;
}

export function seriesOf(days: Pnl['days'], rows: readonly ReportRow[]): readonly PnlDay[] {
  return daysOf(days).map((day) => {
    const ofDay = rows.filter((row) => row.day === day);
    const collected = sumOf(ofDay.filter(({ line }) => COLLECTED.has(line)));
    const net = sumOf(ofDay);
    return { day, collected, costs: collected - net, net };
  });
}
