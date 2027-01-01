import { placesOf } from '../goods-out';
import type { PlacedMove } from '../ports/placed-moves.port';
import { type UnitsAtPlace, type UnitsFor, negated, unitsIn } from './placed-units';
import { isCountedAfter, type LastShelfCounts } from './shelf-counts';
import { atMost } from './shelf-parts';

export interface FoundGoodsOfVariant {
  readonly earlier: readonly PlacedMove[];
  readonly sales: readonly PlacedMove[];
  readonly counts: LastShelfCounts;
  readonly originId: string | null;
  readonly wasSentAgain: boolean;
}

export const isCountedSale = ({ isCounted, units }: PlacedMove): boolean => isCounted && units > 0;

function countedOutSinceSentAgain({ earlier, counts, originId }: FoundGoodsOfVariant): readonly UnitsFor[] {
  const isCountedOut = ({ isCounted, retakenCounts }: PlacedMove): boolean =>
    !isCounted || (retakenCounts !== null && isCountedAfter(counts, originId, retakenCounts));
  return earlier
    .filter((move) => move.units > 0 && isCountedOut(move))
    .map(({ units }) => ({ locationId: originId, units }));
}

function countedOutSinceGivenBack({ earlier, counts }: FoundGoodsOfVariant): readonly UnitsFor[] {
  const givenBack = earlier
    .filter(({ units }) => units < 0)
    .flatMap((move) =>
      placesOf(move).filter(
        ({ locationId }) => !move.isCounted || isCountedAfter(counts, locationId, move.shelfCounts),
      ),
    );
  return negated(givenBack);
}

export function unitsCountedOut(found: FoundGoodsOfVariant): readonly UnitsAtPlace[] {
  const countedOut = found.wasSentAgain ? countedOutSinceSentAgain(found) : countedOutSinceGivenBack(found);
  const wasCountedAt = (place: UnitsAtPlace): boolean =>
    countedOut.some(({ locationId }) => locationId === place.locationId);
  const taken = found.sales.flatMap(({ places }) => places);
  const countedFirst = [...taken.filter(wasCountedAt), ...taken.filter((place) => !wasCountedAt(place))];
  return atMost(unitsIn(countedOut), countedFirst);
}
