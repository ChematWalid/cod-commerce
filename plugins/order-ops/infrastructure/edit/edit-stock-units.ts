import { stockUnitsOf } from '@cod/plugin-order-intake';
import type { LineChange } from '../../domain/edit/cart';

const unitsBefore = (changes: readonly LineChange[]) =>
  stockUnitsOf({ lines: changes.map(({ variantId, from }) => ({ productVariantId: variantId, quantity: from })) });

const unitsAfter = (changes: readonly LineChange[]) =>
  stockUnitsOf({ lines: changes.map(({ variantId, to }) => ({ productVariantId: variantId, quantity: to })) });

export const touchedVariantsOf = (changes: readonly LineChange[]): string[] => [
  ...new Set([...unitsBefore(changes).keys(), ...unitsAfter(changes).keys()]),
];

export function addedUnitsOf(changes: readonly LineChange[]): ReadonlyMap<string, number> {
  const before = unitsBefore(changes);
  const net = [...unitsAfter(changes)].map(([id, units]) => [id, units - (before.get(id) ?? 0)] as const);
  return new Map(net.filter(([, added]) => added > 0));
}
