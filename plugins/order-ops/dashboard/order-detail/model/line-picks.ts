/** A line of an order the agent may take units of. */
export interface PickLine {
  readonly itemId: string;
  /** Null for a variant deleted since. */
  readonly label: string | null;
  /** The units that can still come back, as the server counted them. */
  readonly max: number;
  /** The price one unit was placed at, when the server sends it (an exchange). */
  readonly unitPrice: number | null;
}

/** Units chosen by line id; a line without an entry has none. */
export type Picks = Readonly<Record<string, number>>;

/** The body's `items`/`returned`: the lines with at least one unit, never more than can come back. */
export const chosenUnitsOf = (lines: readonly PickLine[], picks: Picks): { itemId: string; quantity: number }[] =>
  lines.flatMap(({ itemId, max }) => {
    const quantity = Math.min(picks[itemId] ?? 0, max);
    return quantity > 0 ? [{ itemId, quantity }] : [];
  });
