import { RETURN_ERROR_CODES, type ReturnLine, type ReturnState, returnedUnitIdOf } from '@cod/shared';
import { RETURNS_WITHOUT_UNITS } from './constants';
import { ReturnRefusalError } from './errors';

export interface OrderedUnit {
  readonly id: string;
  readonly itemId: string;
  readonly componentId: string | null;
  readonly productId: string | null;
  readonly variantId: string;
  readonly quantity: number;
}

export interface ChosenUnits {
  readonly itemId: string;
  readonly componentId?: string | null | undefined;
  readonly quantity: number;
}

export type ExpectedUnits = Omit<OrderedUnit, 'id'>;

export interface ReturnedUnits extends ExpectedUnits {
  readonly refusedQuantity: number;
}

export interface ArrivedLine extends ReturnLine {
  readonly isPaidFirst: boolean;
}

interface HoldingReturn {
  readonly state: ReturnState;
  readonly items: readonly ChosenUnits[];
}

const quantityOf = (id: string, units: readonly ChosenUnits[]): number =>
  units.reduce((sum, unit) => (returnedUnitIdOf(unit) === id ? sum + unit.quantity : sum), 0);

export function unitsLeftOf(
  ordered: readonly OrderedUnit[],
  returns: readonly HoldingReturn[],
): ReadonlyMap<string, number> {
  const held = returns.filter(({ state }) => !RETURNS_WITHOUT_UNITS.includes(state)).flatMap(({ items }) => items);
  return new Map(ordered.map(({ id, quantity }) => [id, quantity - quantityOf(id, held)]));
}

export const areLeft = (items: readonly ChosenUnits[], left: ReadonlyMap<string, number>): boolean =>
  items.every((unit) => unit.quantity <= (left.get(returnedUnitIdOf(unit)) ?? 0));

export const expectedOf = (
  { itemId, componentId, productId, variantId }: OrderedUnit,
  quantity: number,
): ExpectedUnits => ({
  itemId,
  componentId,
  productId,
  variantId,
  quantity,
});

export const allLeftOf = (ordered: readonly OrderedUnit[], left: ReadonlyMap<string, number>): ExpectedUnits[] =>
  ordered.map((unit) => expectedOf(unit, left.get(unit.id) ?? 0)).filter(({ quantity }) => quantity > 0);

const namesOnlyThePack = (ordered: readonly OrderedUnit[], { itemId, componentId }: ChosenUnits): boolean =>
  (componentId ?? null) === null && ordered.some((unit) => unit.itemId === itemId && unit.componentId !== null);

export function chosenOf(
  ordered: readonly OrderedUnit[],
  left: ReadonlyMap<string, number>,
  chosen: readonly ChosenUnits[],
): ExpectedUnits[] {
  if (chosen.some((units) => namesOnlyThePack(ordered, units))) {
    throw new ReturnRefusalError(RETURN_ERROR_CODES.PACK_PRODUCT_REQUIRED);
  }
  const expected = chosen.flatMap((units) => {
    const unit = ordered.find(({ id, itemId }) => id === returnedUnitIdOf(units) && itemId === units.itemId);
    return unit === undefined || units.quantity > (left.get(unit.id) ?? 0) ? [] : [expectedOf(unit, units.quantity)];
  });
  if (chosen.length === 0 || expected.length < chosen.length) {
    throw new ReturnRefusalError(RETURN_ERROR_CODES.UNITS_EXCEEDED);
  }
  return expected;
}

export interface RefusedMark {
  readonly returnId: string;
  readonly unitId: string;
  readonly refusedQuantity: number;
}
