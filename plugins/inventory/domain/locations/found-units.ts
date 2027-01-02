import { placesOf } from '../goods-out';
import type { PlacedMove } from '../ports/placed-moves.port';
import type { ParcelOut } from './parcel-out';
import { type UnitsAtPlace, type UnitsFor, negated, unitsIn } from './placed-units';
import { isCountedAfter, isLastCountedBetween, type LastShelfCounts } from './shelf-counts';
import { atMost } from './shelf-parts';

export interface GoodsSinceTheyLeft {
  readonly variantId: string;
  readonly outs: readonly ParcelOut[];
  readonly outsOfOthers: readonly ParcelOut[];
  readonly movesOf: (fulfilmentId: string) => readonly PlacedMove[];
  readonly counts: LastShelfCounts;
  readonly originId: string | null;
}

export interface FoundGoodsOfVariant extends GoodsSinceTheyLeft {
  readonly sales: readonly Pick<PlacedMove, 'places'>[];
}

interface UnitsMissed {
  readonly since: number;
  readonly isCounted: boolean;
  readonly places: readonly UnitsFor[];
}

const isSale = ({ units }: PlacedMove): boolean => units > 0;

export const isCountedSale = (move: PlacedMove): boolean => move.isCounted && isSale(move);

const countsAtStart = ({ shelfCounts }: ParcelOut, variantId: string): number => shelfCounts[variantId] ?? 0;

function passedOnAt(out: ParcelOut, { outsOfOthers, variantId }: GoodsSinceTheyLeft): number | null {
  const starts = outsOfOthers
    .filter(({ fulfilmentId }) => fulfilmentId === out.fulfilmentId)
    .map((other) => Math.max(countsAtStart(out, variantId), countsAtStart(other, variantId)));
  return starts.length === 0 ? null : Math.min(...starts);
}

export type UnitsSent = Pick<GoodsSinceTheyLeft, 'originId' | 'outsOfOthers'> & {
  readonly moves: readonly PlacedMove[];
};

const placeAtOrigin = ({ units }: PlacedMove, { originId }: Pick<UnitsSent, 'originId'>): readonly UnitsFor[] => [
  { locationId: originId, units },
];

export function unitsSentWith(fulfilmentId: string, sent: UnitsSent): readonly UnitsFor[] {
  const isShared = sent.outsOfOthers.some((other) => other.fulfilmentId === fulfilmentId);
  return isShared
    ? sent.moves.filter(isSale).flatMap((move) => placeAtOrigin(move, sent))
    : sent.moves.filter((move) => !isSale(move)).flatMap((move) => negated(placesOf(move)));
}

export const costOfSale = (moves: readonly PlacedMove[]): number | null => moves.find(isSale)?.unitCost ?? null;

function missedOnceOutWith(out: ParcelOut, found: GoodsSinceTheyLeft): readonly UnitsMissed[] {
  const moves = found.movesOf(out.fulfilmentId);
  const passedOn = passedOnAt(out, found);
  const countedInAt = out.countedInAt?.[found.variantId] ?? 0;
  if (passedOn === null) {
    return moves
      .filter((move) => !isSale(move))
      .map((move) => ({
        since: Math.max(move.shelfCounts, countedInAt),
        isCounted: move.isCounted,
        places: negated(placesOf(move)),
      }));
  }
  const since = Math.max(passedOn, countedInAt);
  return moves.filter(isSale).map((move) => ({ since, isCounted: move.isCounted, places: placeAtOrigin(move, found) }));
}

function leftOutBetween(out: ParcelOut, next: ParcelOut | undefined, found: GoodsSinceTheyLeft): readonly UnitsFor[] {
  const { counts, variantId, movesOf } = found;
  const until = next === undefined ? Number.POSITIVE_INFINITY : countsAtStart(next, variantId);
  const isCountedByThen = next === undefined || movesOf(next.fulfilmentId).some(isCountedSale);
  return missedOnceOutWith(out, found).flatMap(({ since, isCounted, places }) => {
    const beganCounting = !isCounted && isCountedByThen;
    return places.filter(({ locationId }) =>
      beganCounting
        ? !isCountedAfter(counts, locationId, until)
        : isLastCountedBetween(counts, locationId, { left: since, back: until }),
    );
  });
}

export const unitsLeftOut = (found: GoodsSinceTheyLeft): readonly UnitsFor[] =>
  found.outs.flatMap((out, index) => leftOutBetween(out, found.outs[index + 1], found));

export function unitsCountedOut(found: FoundGoodsOfVariant): readonly UnitsAtPlace[] {
  const countedOut = unitsLeftOut(found);
  const wasCountedAt = (place: UnitsAtPlace): boolean =>
    countedOut.some(({ locationId }) => locationId === place.locationId);
  const taken = found.sales.flatMap(({ places }) => places);
  const countedFirst = [...taken.filter(wasCountedAt), ...taken.filter((place) => !wasCountedAt(place))];
  return atMost(unitsIn(countedOut), countedFirst);
}
