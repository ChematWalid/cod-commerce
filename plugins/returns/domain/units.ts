import { RETURN_ERROR_CODES, type ReturnState } from '@cod/shared';
import { RETURNS_WITHOUT_UNITS } from './constants';
import { ReturnRefusalError } from './errors';

/** A line of an order: its own id, since a variant may be on a paid line and a gift line. */
export interface OrderedLine {
  readonly id: string;
  readonly productId: string | null;
  readonly variantId: string;
  readonly quantity: number;
}

/** Units of one line, as staff choose them. */
export interface ChosenUnits {
  readonly itemId: string;
  readonly quantity: number;
}

/** Units of one line in a recorded return, and how many of them the buyer had refused. */
export interface ReturnedUnits extends ExpectedUnits {
  readonly refusedQuantity: number;
}

/** Units of one line that a return expects. */
export interface ExpectedUnits extends ChosenUnits {
  readonly productId: string | null;
  readonly variantId: string;
}

/**
 * How many units of each line no return holds yet (D5301). A void or reversed return holds none; a processed one keeps all it
 * expected, the missing ones included.
 */
export function unitsLeftOf(
  ordered: readonly OrderedLine[],
  returns: readonly { readonly state: ReturnState; readonly items: readonly ChosenUnits[] }[],
): ReadonlyMap<string, number> {
  const held = returns.filter(({ state }) => !RETURNS_WITHOUT_UNITS.includes(state)).flatMap(({ items }) => items);
  return new Map(
    ordered.map(({ id, quantity }) => [
      id,
      held.filter(({ itemId }) => itemId === id).reduce((left, taken) => left - taken.quantity, quantity),
    ]),
  );
}

/** Whether every one of `items` is still left. */
export const areLeft = (items: readonly ChosenUnits[], left: ReadonlyMap<string, number>): boolean =>
  items.every(({ itemId, quantity }) => quantity <= (left.get(itemId) ?? 0));

const expectedOf = ({ id, productId, variantId }: OrderedLine, quantity: number): ExpectedUnits => ({
  itemId: id,
  productId,
  variantId,
  quantity,
});

/** Every unit no return holds yet. */
export const allLeftOf = (ordered: readonly OrderedLine[], left: ReadonlyMap<string, number>): ExpectedUnits[] =>
  ordered.map((line) => expectedOf(line, left.get(line.id) ?? 0)).filter(({ quantity }) => quantity > 0);

/**
 * The `chosen` units as a return expects them.
 *
 * @throws {ReturnRefusalError} `UNITS_EXCEEDED` for none, more than are left, or another order's line.
 */
export function chosenOf(
  ordered: readonly OrderedLine[],
  left: ReadonlyMap<string, number>,
  chosen: readonly ChosenUnits[],
): ExpectedUnits[] {
  const expected = chosen.flatMap(({ itemId, quantity }) => {
    const line = ordered.find(({ id }) => id === itemId);
    return line === undefined || quantity > (left.get(itemId) ?? 0) ? [] : [expectedOf(line, quantity)];
  });
  if (chosen.length === 0 || expected.length < chosen.length) {
    throw new ReturnRefusalError(RETURN_ERROR_CODES.UNITS_EXCEEDED);
  }
  return expected;
}
