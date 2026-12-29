import { type ArrivedUnits, compareLockIds, type PaidItem, returnedUnitIdOf, type ReturnLine } from '@cod/shared';
import type { ReturnedUnits } from './units';

const byDearer = (left: PaidItem, right: PaidItem): number =>
  right.total * left.quantity - left.total * right.quantity || compareLockIds(left.id, right.id);

type ArrivedLine = Pick<ReturnLine, 'variantId' | 'restockQty' | 'damagedQty'>;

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
  return [...ordered].sort(byDearer).flatMap(({ id, variantId }) => {
    const units = expected.find((back) => returnedUnitIdOf(back) === id);
    if (units === undefined) return [];
    const arrived = left.get(variantId) ?? 0;
    const quantity = Math.min(units.quantity, arrived);
    left.set(variantId, arrived - quantity);
    return [{ id, quantity, refusedQuantity: units.refusedQuantity }];
  });
}
