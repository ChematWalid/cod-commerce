import {
  type ArrivedUnits,
  compareLockIds,
  type PaidItem,
  returnedUnitIdOf,
  type ReturnLine,
  type ReturnResultLine,
} from '@cod/shared';
import type { ReturnedUnits } from './units';

const byDearer = (left: PaidItem, right: PaidItem): number =>
  right.total * left.quantity - left.total * right.quantity || compareLockIds(left.id, right.id);

type ArrivedLine = Pick<ReturnLine, 'variantId' | 'restockQty' | 'damagedQty'>;

export function shortOf(
  expected: readonly ReturnedUnits[],
  { variantId, restockQty, damagedQty }: ArrivedLine,
): ReturnResultLine['short'] {
  const units = expected.filter((back) => back.variantId === variantId);
  const refused = units.reduce((sum, { refusedQuantity }) => sum + refusedQuantity, 0);
  const paid = units.reduce((sum, { quantity }) => sum + quantity, 0) - refused;
  const arrived = restockQty + damagedQty;
  const countedAsRefused = Math.min(arrived, refused);
  const paidAwaited = paid - (arrived - countedAsRefused);
  return countedAsRefused > 0 && paidAwaited > 0 ? { countedAsRefused, paidAwaited } : undefined;
}

export const withFound = (lines: readonly ArrivedLine[], found: ReadonlyMap<string, number>): readonly ArrivedLine[] =>
  lines.map(({ variantId, restockQty, damagedQty }) => ({
    ...{ variantId, damagedQty },
    restockQty: restockQty + (found.get(variantId) ?? 0),
  }));

export function arrivedUnitsOf(
  ordered: readonly PaidItem[],
  expected: readonly ReturnedUnits[],
  lines: readonly ArrivedLine[],
): ArrivedUnits[] {
  const left = new Map(lines.map(({ variantId, restockQty, damagedQty }) => [variantId, restockQty + damagedQty]));
  const taken = (variantId: string, wanted: number): number => {
    const arrived = left.get(variantId) ?? 0;
    const quantity = Math.min(wanted, arrived);
    left.set(variantId, arrived - quantity);
    return quantity;
  };
  const refused = new Map(
    expected.map((units) => [returnedUnitIdOf(units), taken(units.variantId, units.refusedQuantity)]),
  );
  return [...ordered].sort(byDearer).flatMap(({ id, variantId }) => {
    const units = expected.find((back) => returnedUnitIdOf(back) === id);
    if (units === undefined) return [];
    const { refusedQuantity } = units;
    const quantity = (refused.get(id) ?? 0) + taken(variantId, units.quantity - refusedQuantity);
    return [{ id, quantity, refusedQuantity }];
  });
}
