import { placesOf } from '../goods-out';
import type { PlacedMove } from '../ports/placed-moves.port';
import { isPlaced, type UnitsAtPlace, type UnitsFor, negated, unitsIn } from './placed-units';
import { isCountedAfter, isLastCountedBetween, type LastShelfCounts } from './shelf-counts';
import { atMost } from './shelf-parts';

export interface ParcelOut {
  readonly fulfilmentId: string;
  readonly shelfCounts: Readonly<Record<string, number>>;
  readonly endedAt?: Readonly<Record<string, number>>;
}

export interface ParcelGoodsOfVariant {
  readonly variantId: string;
  readonly outs: readonly ParcelOut[];
  readonly outsOfOthers: readonly ParcelOut[];
  readonly movesOf: (fulfilmentId: string) => readonly PlacedMove[];
  readonly counts: LastShelfCounts;
  readonly originId: string | null;
}

export interface FoundGoodsOfVariant extends ParcelGoodsOfVariant {
  readonly sales: readonly PlacedMove[];
}

interface UnitsMissed {
  readonly since: number;
  readonly isCounted: boolean;
  readonly places: readonly UnitsFor[];
}

const isSale = ({ units }: PlacedMove): boolean => units > 0;

export const isCountedSale = (move: PlacedMove): boolean => move.isCounted && isSale(move);

const countsAtStart = ({ shelfCounts }: ParcelOut, variantId: string): number => shelfCounts[variantId] ?? 0;

function passedOnAt(out: ParcelOut, { outsOfOthers, variantId }: ParcelGoodsOfVariant): number | null {
  const endedAt = out.endedAt?.[variantId];
  if (endedAt !== undefined) return endedAt;
  const starts = outsOfOthers
    .filter(({ fulfilmentId }) => fulfilmentId === out.fulfilmentId)
    .map((other) => Math.max(countsAtStart(out, variantId), countsAtStart(other, variantId)));
  return starts.length === 0 ? null : Math.min(...starts);
}

function missedOnceOutWith(out: ParcelOut, found: FoundGoodsOfVariant): readonly UnitsMissed[] {
  const moves = found.movesOf(out.fulfilmentId);
  const since = passedOnAt(out, found);
  if (since === null) {
    return moves
      .filter((move) => !isSale(move))
      .map((move) => ({ since: move.shelfCounts, isCounted: move.isCounted, places: negated(placesOf(move)) }));
  }
  return moves
    .filter(isSale)
    .map(({ units, isCounted }) => ({ since, isCounted, places: [{ locationId: found.originId, units }] }));
}

function leftOutBetween(out: ParcelOut, next: ParcelOut | undefined, found: FoundGoodsOfVariant): readonly UnitsFor[] {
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

export function unitsCountedOut(found: FoundGoodsOfVariant): readonly UnitsAtPlace[] {
  const countedOut = found.outs.flatMap((out, index) => leftOutBetween(out, found.outs[index + 1], found));
  const wasCountedAt = (place: UnitsAtPlace): boolean =>
    countedOut.some(({ locationId }) => locationId === place.locationId);
  const taken = found.sales.flatMap(({ places }) => places);
  const countedFirst = [...taken.filter(wasCountedAt), ...taken.filter((place) => !wasCountedAt(place))];
  return atMost(unitsIn(countedOut), countedFirst);
}

interface UnitsCountedIn {
  readonly out: ParcelOut;
  readonly places: readonly UnitsAtPlace[];
}

function countedInWith(out: ParcelOut, goods: ParcelGoodsOfVariant): readonly UnitsAtPlace[] {
  const { counts, variantId, originId, movesOf } = goods;
  const moves = movesOf(out.fulfilmentId);
  const sales = moves.filter(isCountedSale);
  const returns = moves.filter((move) => !isSale(move));
  const left = countsAtStart(out, variantId);
  const passedOn = passedOnAt(out, goods);
  const back = passedOn ?? Math.max(left, ...returns.map(({ shelfCounts }) => shelfCounts));
  const isCountedIn = ({ locationId }: UnitsFor): boolean => isLastCountedBetween(counts, locationId, { left, back });
  if (passedOn === null) {
    const returned = negated(returns.filter(({ isCounted }) => isCounted).flatMap(placesOf)).filter(isPlaced);
    return atMost(unitsIn(sales.flatMap(placesOf).filter(isCountedIn)), returned);
  }
  return [{ locationId: originId, units: unitsIn(sales) }].filter(isPlaced).filter(isCountedIn);
}

export const unitsCountedIn = (goods: ParcelGoodsOfVariant): readonly UnitsCountedIn[] =>
  goods.outs.map((out) => ({ out, places: countedInWith(out, goods) })).filter(({ places }) => unitsIn(places) > 0);

export function countedInFrom(
  outs: readonly ParcelOut[],
  fulfilmentIds: ReadonlySet<string>,
  variantId: string,
): readonly ParcelOut[] {
  if (fulfilmentIds.size === 0) return outs;
  return outs.map((out) =>
    fulfilmentIds.has(out.fulfilmentId)
      ? { ...out, endedAt: { ...out.endedAt, [variantId]: countsAtStart(out, variantId) } }
      : out,
  );
}
