import { type PackedUnits, type StorefrontPack, unitsPerVariant } from '@cod/shared';
import { type PackedDisplay, truncated } from '../cart/line-display';

export type PackPosition = StorefrontPack['positions'][number];
export type PackChoice = PackPosition['choices'][number];

export type PackPicks = Readonly<Record<number, readonly PackedUnits[]>>;

export interface PositionState {
  readonly position: PackPosition;
  readonly units: readonly PackedUnits[];
  readonly open: number;
}

export interface ChosenPack {
  readonly contents: readonly PackedUnits[];
  readonly packed: readonly PackedDisplay[];
}

const sumOf = (units: readonly PackedUnits[]): number => units.reduce((sum, { quantity }) => sum + quantity, 0);

export const isAsked = ({ choices }: PackPosition): boolean => choices.length > 1;

export const unitsPicked = ({ units }: PositionState, variantId: string): number =>
  units.find((picked) => picked.variantId === variantId)?.quantity ?? 0;

export const canTake = (state: PositionState, choice: PackChoice): boolean =>
  choice.orderable && (state.open > 0 || state.position.quantity === 1);

function stillFitting({ quantity, choices }: PackPosition, picked: readonly PackedUnits[]): readonly PackedUnits[] {
  const orderable = new Set(choices.filter((choice) => choice.orderable).map(({ variantId }) => variantId));
  let left = quantity;
  return picked.flatMap((units) => {
    const kept = orderable.has(units.variantId) ? Math.min(units.quantity, left) : 0;
    left -= kept;
    return kept === 0 ? [] : [{ variantId: units.variantId, quantity: kept }];
  });
}

function stateOf(position: PackPosition, picks: PackPicks): PositionState {
  const units = isAsked(position)
    ? stillFitting(position, picks[position.position] ?? [])
    : position.choices.map(({ variantId }) => ({ variantId, quantity: position.quantity }));
  return { position, units, open: position.quantity - sumOf(units) };
}

export const positionStatesOf = (pack: StorefrontPack | null, picks: PackPicks): readonly PositionState[] =>
  (pack?.positions ?? []).map((position) => stateOf(position, picks));

function withUnitsOf(state: PositionState, variantId: string, quantity: number): readonly PackedUnits[] {
  const isPicked = state.units.some((picked) => picked.variantId === variantId);
  const units = isPicked ? state.units : [...state.units, { variantId, quantity }];
  return units
    .map((picked) => (picked.variantId === variantId ? { variantId, quantity } : picked))
    .filter((picked) => picked.quantity > 0);
}

export function withChoice(state: PositionState, variantId: string): readonly PackedUnits[] {
  if (state.position.quantity === 1) return [{ variantId, quantity: 1 }];
  return withUnitsOf(state, variantId, unitsPicked(state, variantId) + state.open);
}

export const withOneMore = (state: PositionState, variantId: string): readonly PackedUnits[] =>
  state.open === 0 ? state.units : withUnitsOf(state, variantId, unitsPicked(state, variantId) + 1);

export const withOneFewer = (state: PositionState, variantId: string): readonly PackedUnits[] =>
  withUnitsOf(state, variantId, Math.max(0, unitsPicked(state, variantId) - 1));

export const stillOpen = (states: readonly PositionState[]): readonly PositionState[] =>
  states.filter(({ open }) => open > 0);

function displaysOf({ position, units }: PositionState): readonly PackedDisplay[] {
  return units.map(({ variantId, quantity }) => ({
    name: truncated(position.productName),
    variantLabel: truncated(position.choices.find((choice) => choice.variantId === variantId)?.label ?? ''),
    quantity,
  }));
}

export function chosenPackOf(states: readonly PositionState[]): ChosenPack | null {
  if (states.length === 0 || stillOpen(states).length > 0) return null;
  const units = unitsPerVariant(states.flatMap((state) => state.units));
  return {
    contents: [...units].map(([variantId, quantity]) => ({ variantId, quantity })),
    packed: states.flatMap(displaysOf),
  };
}
