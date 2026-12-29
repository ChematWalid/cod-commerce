import { type ArrivedUnits, compareLockIds, type PaidItem, returnedUnitIdOf, type ReturnLine } from '@cod/shared';
import type { ReturnedUnits } from './units';

const byDearer = (left: PaidItem, right: PaidItem): number =>
  right.total * left.quantity - left.total * right.quantity || compareLockIds(left.id, right.id);

export function arrivedUnitsOf(
  ordered: readonly PaidItem[],
  expected: readonly ReturnedUnits[],
  lines: readonly Pick<ReturnLine, 'variantId' | 'restockQty' | 'damagedQty'>[],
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
