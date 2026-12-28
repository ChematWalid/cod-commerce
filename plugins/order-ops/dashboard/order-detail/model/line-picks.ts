import type { PackOfUnits } from '@cod/shared';

export interface PickLine {
  readonly id: string;
  readonly itemId: string;
  readonly componentId: string | null;
  readonly pack: PackOfUnits | null;
  /** Null for a variant deleted since. */
  readonly label: string | null;
  /** The units that can still come back, as the server counted them. */
  readonly max: number;
  /** The price one unit was placed at, when the server sends it (an exchange). */
  readonly unitPrice: number | null;
}

/** Units chosen by the id of the pick line; a line without an entry has none. */
export type Picks = Readonly<Record<string, number>>;

export type PickedUnits = Pick<PickLine, 'itemId' | 'componentId'> & { readonly quantity: number };

/** The body's `items`/`returned`: the lines with at least one unit, never more than can come back. */
export const chosenUnitsOf = (lines: readonly PickLine[], picks: Picks): PickedUnits[] =>
  lines.flatMap(({ id, itemId, componentId, max }) => {
    const quantity = Math.min(picks[id] ?? 0, max);
    return quantity > 0 ? [{ itemId, componentId, quantity }] : [];
  });
