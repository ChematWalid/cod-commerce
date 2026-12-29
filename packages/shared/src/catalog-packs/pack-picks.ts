import { unitsPerVariant } from '../orders/units-per-variant';
import { byCoreId } from '../pricing/core-id';
import type { PackedUnits } from '../pricing/pack-contents';

interface ChoiceFacts {
  readonly variantId: string;
  readonly orderable: boolean;
}

interface PositionFacts {
  readonly position: number;
  readonly quantity: number;
  readonly choices: readonly ChoiceFacts[];
}

/** The units picked so far, by the position of a pack. */
export type PackPicks = Readonly<Record<number, readonly PackedUnits[]>>;

/** A position of a pack with the units picked for it, and how many are still open. */
export interface PositionState<Position extends PositionFacts> {
  readonly position: Position;
  readonly units: readonly PackedUnits[];
  readonly open: number;
}

type Picked = PositionState<PositionFacts>;

const sumOf = (units: readonly PackedUnits[]): number => units.reduce((sum, { quantity }) => sum + quantity, 0);

/** Whether somebody has to choose: a position with one choice is packed as it is. */
export const isAsked = ({ choices }: { readonly choices: readonly unknown[] }): boolean => choices.length > 1;

export const unitsPicked = ({ units }: Picked, variantId: string): number =>
  units.find((picked) => picked.variantId === variantId)?.quantity ?? 0;

/** Whether a tap on the choice, or its plus, does something. */
export const canTake = ({ open, position }: Picked, choice: ChoiceFacts): boolean =>
  choice.orderable && (open > 0 || position.quantity === 1);

function stillFitting({ quantity, choices }: PositionFacts, picked: readonly PackedUnits[]): readonly PackedUnits[] {
  const orderable = new Set(choices.filter((choice) => choice.orderable).map(({ variantId }) => variantId));
  let left = quantity;
  return picked.flatMap(({ variantId, quantity: units }) => {
    const kept = orderable.has(variantId) ? Math.min(units, left) : 0;
    left -= kept;
    return kept === 0 ? [] : [{ variantId, quantity: kept }];
  });
}

/** Each position with the picks that still fit it. */
export const positionStatesOf = <Position extends PositionFacts>(
  positions: readonly Position[],
  picks: PackPicks,
): readonly PositionState<Position>[] =>
  positions.map((position) => {
    const units = isAsked(position)
      ? stillFitting(position, picks[position.position] ?? [])
      : position.choices.map(({ variantId }) => ({ variantId, quantity: position.quantity }));
    return { position, units, open: position.quantity - sumOf(units) };
  });

function withUnitsOf({ units }: Picked, variantId: string, quantity: number): readonly PackedUnits[] {
  const isPicked = units.some((picked) => picked.variantId === variantId);
  const listed = isPicked ? units : [...units, { variantId, quantity }];
  return listed
    .map((picked) => (picked.variantId === variantId ? { variantId, quantity } : picked))
    .filter((picked) => picked.quantity > 0);
}

/** A tap on a choice: it replaces a single unit, and fills every unit still open of several. */
export const withChoice = (state: Picked, variantId: string): readonly PackedUnits[] =>
  state.position.quantity === 1
    ? [{ variantId, quantity: 1 }]
    : withUnitsOf(state, variantId, unitsPicked(state, variantId) + state.open);

export const withOneMore = (state: Picked, variantId: string): readonly PackedUnits[] =>
  state.open === 0 ? state.units : withUnitsOf(state, variantId, unitsPicked(state, variantId) + 1);

export const withOneFewer = (state: Picked, variantId: string): readonly PackedUnits[] =>
  withUnitsOf(state, variantId, Math.max(0, unitsPicked(state, variantId) - 1));

export const stillOpen = <State extends Picked>(states: readonly State[]): readonly State[] =>
  states.filter(({ open }) => open > 0);

/** The contents of one pack once nothing is open, sorted by variant; null before that and for a pack without positions. */
export function chosenContentsOf(states: readonly Picked[]): readonly PackedUnits[] | null {
  if (states.length === 0 || stillOpen(states).length > 0) return null;
  return [...unitsPerVariant(states.flatMap(({ units }) => units))]
    .map(([variantId, quantity]) => ({ variantId, quantity }))
    .sort((left, right) => byCoreId(left.variantId, right.variantId));
}

/** The picks behind `contents`: what the positions without a choice take is left out. */
export function picksOfContents(positions: readonly PositionFacts[], contents: readonly PackedUnits[]): PackPicks {
  const packed = unitsPerVariant(
    positions
      .filter((position) => !isAsked(position))
      .flatMap(({ choices, quantity }) => choices.map(({ variantId }) => ({ variantId, quantity }))),
  );
  const chosen = contents
    .map(({ variantId, quantity }) => ({ variantId, quantity: quantity - (packed.get(variantId) ?? 0) }))
    .filter(({ quantity }) => quantity > 0);
  return Object.fromEntries(
    positions
      .filter(isAsked)
      .map(({ position, choices }) => [
        position,
        chosen.filter((units) => choices.some(({ variantId }) => variantId === units.variantId)),
      ]),
  );
}
