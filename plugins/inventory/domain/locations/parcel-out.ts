export interface ParcelOut {
  readonly fulfilmentId: string;
  readonly shelfCounts: Readonly<Record<string, number>>;
  readonly countedInAt?: Readonly<Record<string, number>>;
}

export const countedIn = (outs: readonly ParcelOut[], variantId: string, count: number): readonly ParcelOut[] =>
  outs.map((out) => ({ ...out, countedInAt: { ...out.countedInAt, [variantId]: count } }));

export const leftWithAny = (outs: readonly ParcelOut[], fulfilmentIds: ReadonlySet<string>): boolean =>
  outs.some(({ fulfilmentId }) => fulfilmentIds.has(fulfilmentId));
