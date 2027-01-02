import {
  AFTER_GROSS_PROFIT,
  confirmationRateOf,
  deliveryRateOf,
  type Figure,
  type PerDelivered,
  type Pnl,
  type PnlCategory,
  type PnlGroup,
  type PnlPart,
  PROFIT_LINES,
  type ProfitGroup,
  type ProfitHealthItem,
  type ProfitLineKey,
  wholePercentOf,
  wholeQuotientOf,
} from '@cod/shared';
import { unpricedProductsIn } from './checklist';
import type { OrderCounts, ReportRow } from './report-facts';
import { seriesOf, sumOf } from './series';

export interface PnlFacts {
  readonly days: Pnl['days'];
  readonly isOneStore: boolean;
  readonly rows: readonly ReportRow[];
  readonly orders: OrderCounts;
  readonly missing: readonly ProfitHealthItem[];
  readonly changedSince: number | null;
  readonly seesExpenses: boolean;
}

const GROUPS: readonly ProfitGroup[] = [...new Set(PROFIT_LINES.map(({ group }) => group))];
const SHOWN_WITH_AN_AMOUNT_ONLY: readonly ProfitGroup[] = ['carriers'];

const figureOf = (amount: number, collected: number): Figure => ({
  amount,
  percent: collected > 0 ? wholePercentOf(amount, collected) : null,
});

function categoriesIn(rows: readonly ReportRow[]): readonly PnlCategory[] {
  const keys = new Set(rows.flatMap(({ category }) => category ?? []));
  return [...keys].sort().map((key) => ({ key, amount: sumOf(rows.filter(({ category }) => category === key)) }));
}

function partOf(line: ProfitLineKey, hasCategories: boolean, rows: readonly ReportRow[]): PnlPart {
  const ofLine = rows.filter((row) => row.line === line);
  return { line, amount: sumOf(ofLine), ...(hasCategories && { categories: categoriesIn(ofLine) }) };
}

function groupsOf(rows: readonly ReportRow[], seesExpenses: boolean): readonly PnlGroup[] {
  const groups = GROUPS.map((key) => {
    const hasCategories = seesExpenses && AFTER_GROSS_PROFIT.includes(key);
    const lines = PROFIT_LINES.filter(({ group }) => group === key);
    const parts = lines.map(({ key: line }) => partOf(line, hasCategories, rows));
    return { key, amount: sumOf(parts), parts };
  });
  const collected = sumOf(groups.filter(({ key }) => key === 'collected'));
  return groups.map((group) => ({ ...group, ...figureOf(group.amount, collected) }));
}

const isShown = ({ key, parts }: PnlGroup): boolean =>
  !SHOWN_WITH_AN_AMOUNT_ONLY.includes(key) || parts.some(({ amount }) => amount !== 0);

export function perDeliveredOf(net: number, delivered: number, isIncomplete: boolean): PerDelivered {
  if (delivered === 0) return { state: 'none' };
  return isIncomplete ? { state: 'incomplete' } : { state: 'known', amount: wholeQuotientOf(net, delivered) };
}

export function pnlOf({ days, isOneStore, rows, orders, seesExpenses, ...told }: PnlFacts): Pnl {
  const counted = rows.filter(({ isShared }) => !isShared);
  const groups = groupsOf(counted, seesExpenses);
  const amountIn = (keys: readonly ProfitGroup[]) => sumOf(groups.filter(({ key }) => keys.includes(key)));
  const [collected, net] = [amountIn(['collected']), sumOf(groups)];
  const { delivered, cameBack, confirmed, placed } = orders;
  return {
    days,
    groups: groups.filter(isShown),
    grossProfit: figureOf(net - amountIn(AFTER_GROSS_PROFIT), collected),
    netProfit: figureOf(net, collected),
    sharedElsewhere: isOneStore ? sumOf(rows.filter(({ isShared }) => isShared)) : null,
    ...{ missing: told.missing, missingCount: told.missing.length, changedSince: told.changedSince },
    perDelivered: perDeliveredOf(net, delivered, unpricedProductsIn(counted) > 0),
    adCostPerDelivered: delivered === 0 ? null : wholeQuotientOf(0 - amountIn(['ads']), delivered),
    deliveryRate: deliveryRateOf({ delivered, cameBack }),
    confirmationRate: confirmationRateOf({ confirmed, all: placed }),
    series: seriesOf(days, counted),
  };
}
