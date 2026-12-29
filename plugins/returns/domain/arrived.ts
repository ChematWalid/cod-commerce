import { type ArrivedUnits, compareLockIds, type PaidItem, returnedUnitIdOf, type ReturnResultLine } from '@cod/shared';
import type { ArrivedLine, ReturnedUnits } from './units';

const byDearer = (left: PaidItem, right: PaidItem): number =>
  right.total * left.quantity - left.total * right.quantity || compareLockIds(left.id, right.id);

type CountedLine = Pick<ArrivedLine, 'variantId' | 'restockQty' | 'damagedQty' | 'isPaidFirst'>;

export function shortOf(
  expected: readonly ReturnedUnits[],
  { variantId, restockQty, damagedQty, isPaidFirst }: CountedLine,
): ReturnResultLine['short'] {
  const units = expected.filter((back) => back.variantId === variantId);
  const refused = units.reduce((sum, { refusedQuantity }) => sum + refusedQuantity, 0);
  const paid = units.reduce((sum, { quantity }) => sum + quantity, 0) - refused;
  const arrived = restockQty + damagedQty;
  const countedAsRefused = isPaidFirst ? Math.max(0, arrived - paid) : Math.min(arrived, refused);
  const paidAwaited = paid - (arrived - countedAsRefused);
  return countedAsRefused > 0 && paidAwaited > 0 ? { countedAsRefused, paidAwaited } : undefined;
}

export const canChooseFirst = (expected: readonly ReturnedUnits[], line: CountedLine): boolean =>
  shortOf(expected, { ...line, isPaidFirst: false }) !== undefined;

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
