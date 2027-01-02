import type { PnlDay } from '@cod/shared';

const MOST_DAYS_APART = 92;
const WEEK = 7;

export interface ChartStep {
  readonly from: string;
  readonly to: string;
  readonly collected: number;
  readonly costs: number;
  readonly net: number;
}

const sum = (days: readonly PnlDay[], key: 'collected' | 'costs' | 'net'): number =>
  days.reduce((total, day) => total + day[key], 0);

function stepOf(days: readonly PnlDay[]): readonly ChartStep[] {
  const [first, last] = [days[0], days.at(-1)];
  if (first === undefined || last === undefined) return [];
  return [
    {
      ...{ from: first.day, to: last.day },
      ...{ collected: sum(days, 'collected'), costs: sum(days, 'costs'), net: sum(days, 'net') },
    },
  ];
}

export const isPerWeek = (series: readonly PnlDay[]): boolean => series.length > MOST_DAYS_APART;

export function stepsOf(series: readonly PnlDay[]): readonly ChartStep[] {
  const size = isPerWeek(series) ? WEEK : 1;
  const count = Math.ceil(series.length / size);
  return Array.from({ length: count }, (_, at) => stepOf(series.slice(at * size, (at + 1) * size))).flat();
}

export const hasMovement = (steps: readonly ChartStep[]): boolean =>
  steps.some(({ collected, costs }) => collected !== 0 || costs !== 0);

export const CHART_WIDTH = 600;
export const CHART_HEIGHT = 200;

export interface DayChart {
  readonly highest: number;
  readonly lowest: number;
  readonly zeroAt: number;
  readonly collected: string;
  readonly costs: string;
}

export function dayChartOf(steps: readonly ChartStep[]): DayChart {
  const amounts = steps.flatMap(({ collected, costs }) => [collected, costs]);
  const [highest, lowest] = [Math.max(0, ...amounts), Math.min(0, ...amounts)];
  const heightOf = (amount: number): number => ((highest - amount) / (highest - lowest || 1)) * CHART_HEIGHT;
  const across = Math.max(steps.length - 1, 1);
  const lineOf = (key: 'collected' | 'costs'): string =>
    steps.map((step, at) => `${((at / across) * CHART_WIDTH).toFixed(1)},${heightOf(step[key]).toFixed(1)}`).join(' ');
  return { highest, lowest, zeroAt: heightOf(0), collected: lineOf('collected'), costs: lineOf('costs') };
}
