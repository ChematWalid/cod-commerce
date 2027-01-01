import { chosenContentsOf, type PackedUnits, type PositionState, type StorefrontPack } from '@cod/shared';
import { type PackedDisplay, truncated } from '../cart/line-display';

export type ShopPosition = StorefrontPack['positions'][number];
export type ShopChoice = ShopPosition['choices'][number];
export type ShopPositionState = PositionState<ShopPosition>;

export interface ChosenPack {
  readonly contents: readonly PackedUnits[];
  readonly packed: readonly PackedDisplay[];
}

function displaysOf({ position, units }: ShopPositionState): readonly PackedDisplay[] {
  return units.map(({ variantId, quantity }) => ({
    name: truncated(position.productName),
    variantLabel: truncated(position.choices.find((choice) => choice.variantId === variantId)?.label ?? ''),
    quantity,
  }));
}

export function chosenPackOf(states: readonly ShopPositionState[]): ChosenPack | null {
  const contents = chosenContentsOf(states);
  return contents === null ? null : { contents, packed: states.flatMap(displaysOf) };
}
