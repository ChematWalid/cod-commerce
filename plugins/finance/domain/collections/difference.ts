import {
  COLLECTION_DIFFERENCES,
  type CollectionDifferenceKind,
  type CollectionDifferenceView,
  MIXED_DIFFERENCE,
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

const NAMES_ITS_ORDERS = 'missing-parcels';

const hasItsSign = ({ category, amount }: DifferenceLine): boolean => {
  const { sign } = COLLECTION_DIFFERENCES[category];
  return sign === 'either' || (sign === 'plus') === amount > 0;
};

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
  const isExplained =
    cashOf(lines) === difference &&
    new Set(lines.map(({ category }) => category)).size === lines.length &&
    lines.every((line) => hasItsSign(line) && namesItsOrders(line, covered));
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
