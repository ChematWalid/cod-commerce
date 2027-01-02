export const UNITS_IN_THE_WAY_KINDS = ['on-shelf', 'damaged', 'held', 'with-carrier'] as const;
export type UnitsInTheWayKind = (typeof UNITS_IN_THE_WAY_KINDS)[number];

/** `count` is null for a member who may not see the stock. */
export interface UnitsInTheWay {
  readonly kind: UnitsInTheWayKind;
  readonly count: number | null;
}

/** What an old option can become, sent as `newOptions` beside the code. `areCounted`: they start at 0 units. */
export interface NewOptions {
  readonly combinations: readonly (readonly string[])[];
  readonly areCounted: boolean;
}

/** An option that can't be removed yet, sent as `inTheWay` beside the code of the refusal. */
export interface OptionInTheWay {
  readonly variantId: string;
  readonly name: string;
  readonly units: readonly UnitsInTheWay[];
}
