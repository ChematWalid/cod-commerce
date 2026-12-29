import {
  chosenContentsOf,
  DISPLAY_NAME_SEPARATOR,
  type PackedUnits,
  type PackPicks,
  type PositionState,
  picksOfContents,
  positionStatesOf,
  type StorefrontPack,
} from '@cod/shared';
import type { PackChoice, PackedNames } from './form';

export type StaffPosition = StorefrontPack['positions'][number];
export type StaffChoice = StaffPosition['choices'][number];
export type StaffPositionState = PositionState<StaffPosition>;

const whateverStaffMayOrder = ({ choices, ...position }: StaffPosition): StaffPosition => ({
  ...position,
  choices: choices.map((choice) => ({ ...choice, orderable: true })),
});

export function staffStatesOf(
  { positions }: StorefrontPack,
  touched: PackPicks | null,
  contents: readonly PackedUnits[] | null,
): readonly StaffPositionState[] {
  const offered = positions.map(whateverStaffMayOrder);
  return positionStatesOf(offered, touched ?? picksOfContents(offered, contents ?? []));
}

export const choiceNameOf = ({ productName }: StaffPosition, { label }: StaffChoice): string =>
  label === '' ? productName : label;

const packedNameOf = ({ productName }: StaffPosition, { label }: StaffChoice): string =>
  [productName, label].filter((part) => part !== '').join(DISPLAY_NAME_SEPARATOR);

export function packChoiceOf(states: readonly StaffPositionState[]): PackChoice | null {
  const contents = chosenContentsOf(states);
  if (contents === null) return null;
  const packedNames: PackedNames = Object.fromEntries(
    states.flatMap(({ position }) =>
      position.choices.map((choice) => [choice.variantId, packedNameOf(position, choice)] as const),
    ),
  );
  return { contents, packedNames };
}
