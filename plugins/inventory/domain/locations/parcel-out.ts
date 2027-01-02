export interface ParcelOut {
  readonly fulfilmentId: string;
  readonly shelfCounts: Readonly<Record<string, number>>;
  readonly countedInAt?: Readonly<Record<string, number>>;
}

export const countedIn = (outs: readonly ParcelOut[], variantId: string, count: number): readonly ParcelOut[] =>
  outs.map((out) => ({ ...out, countedInAt: { ...out.countedInAt, [variantId]: count } }));
