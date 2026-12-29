export interface CheckedStore {
  readonly businessId: string;
  readonly storeId: string;
}

export interface HoldFigures {
  readonly variantId: string;
  readonly allocated: number;
  readonly owed: number;
}

export type HoldMismatch = CheckedStore & HoldFigures;

export const holdMismatchesOf = (store: CheckedStore, figures: readonly HoldFigures[]): HoldMismatch[] =>
  figures.filter(({ allocated, owed }) => allocated !== owed).map((figure) => ({ ...store, ...figure }));
