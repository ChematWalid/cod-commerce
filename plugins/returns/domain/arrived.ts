import {
  type ArrivedUnits,
  compareLockIds,
  type PaidFirstCounts,
  type PaidItem,
  returnedUnitIdOf,
  type ReturnResultLine,
} from '@cod/shared';
import type { ArrivedLine, ReturnedUnits } from './units';

const byDearer = (left: PaidItem, right: PaidItem): number =>
  right.total * left.quantity - left.total * right.quantity || compareLockIds(left.id, right.id);

type CountedLine = Pick<ArrivedLine, 'variantId' | 'restockQty' | 'damagedQty' | 'isPaidFirst'>;

function countsOf(
  expected: readonly ReturnedUnits[],
  { variantId, restockQty, damagedQty, isPaidFirst }: CountedLine,
): PaidFirstCounts {
  const units = expected.filter((back) => back.variantId === variantId);
  const refused = units.reduce((sum, { refusedQuantity }) => sum + refusedQuantity, 0);
  const paid = units.reduce((sum, { quantity }) => sum + quantity, 0) - refused;
  const arrived = restockQty + damagedQty;
  const refusedArrived = isPaidFirst ? Math.max(0, arrived - paid) : Math.min(arrived, refused);
  const paidArrived = arrived - refusedArrived;
  return { paidArrived, paidAwaited: paid - paidArrived, refusedArrived, refusedAwaited: refused - refusedArrived };
}

export function shortOf(expected: readonly ReturnedUnits[], line: CountedLine): ReturnResultLine['short'] {
  const { refusedArrived: countedAsRefused, paidAwaited } = countsOf(expected, line);
  return countedAsRefused > 0 && paidAwaited > 0 ? { countedAsRefused, paidAwaited } : undefined;
}

export const canChooseFirst = (expected: readonly ReturnedUnits[], line: CountedLine): boolean =>
  shortOf(expected, { ...line, isPaidFirst: false }) !== undefined;

export const paidFirstOf = (expected: readonly ReturnedUnits[], line: CountedLine): PaidFirstCounts | undefined =>
  line.isPaidFirst && canChooseFirst(expected, line) ? countsOf(expected, line) : undefined;

export const withFound = (line: CountedLine, found: ReadonlyMap<string, number>): CountedLine => ({
  ...line,
  restockQty: line.restockQty + (found.get(line.variantId) ?? 0),
});

export function arrivedUnitsOf(
  ordered: readonly PaidItem[],
  expected: readonly ReturnedUnits[],
  lines: readonly CountedLine[],
): ArrivedUnits[] {
  const left = new Map(lines.map(({ variantId, restockQty, damagedQty }) => [variantId, restockQty + damagedQty]));
  const paidFirst = new Set(lines.filter(({ isPaidFirst }) => isPaidFirst).map(({ variantId }) => variantId));
  const taken = (variantId: string, wanted: number): number => {
    const arrived = left.get(variantId) ?? 0;
    const quantity = Math.min(wanted, arrived);
    left.set(variantId, arrived - quantity);
    return quantity;
  };
  const awaited = [...ordered].sort(byDearer).flatMap(({ id }) => {
    const units = expected.find((back) => returnedUnitIdOf(back) === id);
    return units === undefined ? [] : [{ ...units, id }];
  });
  const refusedOf = (isPaidFirst: boolean): [string, number][] =>
    awaited
      .filter(({ variantId }) => paidFirst.has(variantId) === isPaidFirst)
      .map(({ id, variantId, refusedQuantity }) => [id, taken(variantId, refusedQuantity)]);
  const refusedFirst = refusedOf(false);
  const paid = new Map(
    awaited.map(({ id, variantId, quantity, refusedQuantity }) => [id, taken(variantId, quantity - refusedQuantity)]),
  );
  const refused = new Map([...refusedFirst, ...refusedOf(true)]);
  return awaited.map(({ id }) => {
    const refusedQuantity = refused.get(id) ?? 0;
    return { id, quantity: refusedQuantity + (paid.get(id) ?? 0), refusedQuantity };
  });
}
