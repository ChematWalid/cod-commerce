export interface LastShelfCounts {
  readonly everywhere: number;
  readonly atRest: number;
  readonly perLocation: ReadonlyMap<string, number>;
}

export interface LastCountDates {
  readonly everywhere: Date;
  readonly atRest: Date | undefined;
  readonly perLocation: ReadonlyMap<string, Date>;
}

export const NEVER_COUNTED: LastShelfCounts = { everywhere: 0, atRest: 0, perLocation: new Map() };

const lastCountAt = ({ everywhere, atRest, perLocation }: LastShelfCounts, locationId: string | null): number =>
  Math.max(everywhere, locationId === null ? atRest : (perLocation.get(locationId) ?? 0));

export function lastCountedAt(counts: LastShelfCounts, dates: LastCountDates, locationId: string | null): Date {
  if (lastCountAt(counts, locationId) === counts.everywhere) return dates.everywhere;
  return (locationId === null ? dates.atRest : dates.perLocation.get(locationId)) ?? dates.everywhere;
}

export const isCountedAfter = (counts: LastShelfCounts, locationId: string | null, shelfCounts: number): boolean =>
  lastCountAt(counts, locationId) > shelfCounts;

export const isLastCountedBetween = (
  counts: LastShelfCounts,
  locationId: string | null,
  { left, back }: { readonly left: number; readonly back: number },
): boolean => isCountedAfter(counts, locationId, left) && !isCountedAfter(counts, locationId, back);
