import {
  type CollectionDifferenceKind,
  type CollectionDifferenceView,
  MIXED_DIFFERENCE,
  NAMES_ITS_ORDERS,
} from '@cod/shared';
import { DifferenceUnexplainedError } from '../errors';
import { cashOf, type CoveredOrder } from './coverage';

export interface DifferenceLine extends CollectionDifferenceView {
  readonly orderIds?: readonly string[];
}

export interface ExplainedDifference {
  readonly lines: readonly CollectionDifferenceView[];
  readonly unpaidOrderIds: ReadonlySet<string>;
}

function namesItsOrders({ category, amount, orderIds }: DifferenceLine, covered: readonly CoveredOrder[]) {
  if (category !== NAMES_ITS_ORDERS) return orderIds === undefined;
  const named = new Set(orderIds);
  const unpaid = covered.filter(({ id }) => named.has(id));
  return named.size > 0 && unpaid.length === named.size && cashOf(unpaid) === -amount;
}

export function explained(
  lines: readonly DifferenceLine[],
  difference: number,
  covered: readonly CoveredOrder[],
): ExplainedDifference {
  const isExplained = cashOf(lines) === difference && lines.every((line) => namesItsOrders(line, covered));
  if (!isExplained) throw new DifferenceUnexplainedError();
  return {
    lines: lines.map(({ category, amount }) => ({ category, amount })),
    unpaidOrderIds: new Set(lines.flatMap(({ orderIds = [] }) => orderIds)),
  };
}

export function differenceKindOf(lines: readonly CollectionDifferenceView[]): CollectionDifferenceKind | null {
  const [first, ...others] = lines;
  if (first === undefined) return null;
  return others.length === 0 ? first.category : MIXED_DIFFERENCE;
}
