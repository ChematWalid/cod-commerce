import {
  netPerPlace,
  type PlaceUnits,
  type Rerouted,
  reroutedIn,
  rowsOf,
  type UnitsAtPlace,
  type UnitsFor,
  isPlaced,
  negated,
  unitsIn,
} from './locations/placed-units';
import { isCountedAfter, isLastCountedBetween, type LastShelfCounts } from './locations/shelf-counts';

export interface GoodsMove {
  readonly movementId: string;
  readonly variantId: string;
  readonly fulfilmentId: string;
  readonly units: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly fulfilmentState: string;
  readonly soldAt: Date;
  readonly shelfCounts: number;
  readonly isTold: boolean;
  readonly places: readonly UnitsAtPlace[];
}

export interface GoodsOut {
  readonly outQty: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly parcelId: string | null;
  readonly dispatchedAt: Date | null;
  readonly journalledLost: number;
  readonly journalledLostFromShelf: number;
  readonly lostEndId: string | null;
}

export interface DispatchedParcel {
  readonly id: string;
  readonly fulfilmentId: string | null;
  readonly dispatchedAt: Date | null;
}

export function nothingOutOf(movesOldestFirst: readonly GoodsMove[], parcel: DispatchedParcel | null): GoodsOut {
  const lastSale = movesOldestFirst.filter(({ units }) => units > 0).at(-1);
  const { isCounted, unitCost } = lastSale ?? { isCounted: false, unitCost: null };
  return {
    outQty: 0,
    isCounted,
    unitCost,
    parcelId: parcel?.id ?? null,
    dispatchedAt: parcel?.dispatchedAt ?? null,
    journalledLost: 0,
    journalledLostFromShelf: 0,
    lostEndId: null,
  };
}

const settledOf = (moves: readonly GoodsMove[]): readonly GoodsMove[] =>
  moves.filter(({ fulfilmentState }) => fulfilmentState !== 'Pending');

export const leftWithParcel = (moves: readonly GoodsMove[], parcel: DispatchedParcel | null): boolean =>
  parcel !== null &&
  settledOf(moves).some(({ units, fulfilmentId }) => units > 0 && fulfilmentId === parcel.fulfilmentId);

export const untoldOf = (moves: readonly GoodsMove[]): readonly GoodsMove[] =>
  settledOf(moves).filter(({ isTold }) => !isTold);

export const placesOf = ({ places, units }: Pick<GoodsMove, 'places' | 'units'>): readonly UnitsFor[] =>
  places.length === 0 ? [{ locationId: null, units }] : rowsOf(netPerPlace(places));

export interface PutBack {
  readonly onShelf: readonly UnitsFor[];
  readonly recountedQty: number;
}

export function putBackBy(cancellations: readonly GoodsMove[], counts: LastShelfCounts): PutBack {
  const onShelf = cancellations
    .filter(({ isCounted }) => isCounted)
    .flatMap((move) =>
      placesOf(move).filter(({ locationId }) => !isCountedAfter(counts, locationId, move.shelfCounts)),
    );
  return { onShelf: negated(onShelf), recountedQty: unitsIn(onShelf) - unitsIn(cancellations) };
}

function unitsToTell(moves: readonly GoodsMove[], counts: LastShelfCounts): readonly UnitsFor[] {
  const untold = untoldOf(moves).filter(({ isCounted }) => isCounted);
  const isBackAfterACount = ({ fulfilmentId, shelfCounts: left }: GoodsMove, locationId: string | null): boolean =>
    untold.some(
      (move) =>
        move.units < 0 &&
        move.fulfilmentId === fulfilmentId &&
        isLastCountedBetween(counts, locationId, { left, back: move.shelfCounts }),
    );
  return untold.flatMap((move) =>
    placesOf(move).filter(({ locationId }) => move.units < 0 || !isBackAfterACount(move, locationId)),
  );
}

export const unplacedUnitsToTell = (moves: readonly GoodsMove[], counts: LastShelfCounts): number =>
  unitsIn(unitsToTell(moves, counts).filter((row) => !isPlaced(row)));

export const placedUnitsToTell = (moves: readonly GoodsMove[], counts: LastShelfCounts): PlaceUnits =>
  netPerPlace(unitsToTell(moves, counts).filter(isPlaced));

export const leftFrom = (moves: readonly GoodsMove[]): readonly UnitsAtPlace[] =>
  rowsOf(
    netPerPlace(
      settledOf(moves)
        .filter(({ fulfilmentState }) => fulfilmentState !== 'Cancelled')
        .flatMap(({ places }) => places),
    ),
  );

export function reroutesToTell(moves: readonly GoodsMove[]): readonly Rerouted[] {
  const untoldIds = new Set(untoldOf(moves).map(({ fulfilmentId }) => fulfilmentId));
  return [...untoldIds].flatMap((untoldId) => {
    const ofFulfilment = settledOf(moves).filter(({ fulfilmentId }) => fulfilmentId === untoldId);
    return reroutedIn(netPerPlace(ofFulfilment.flatMap(({ places }) => places))) ?? [];
  });
}

export function goodsOutAfter(
  known: GoodsOut | undefined,
  movesOldestFirst: readonly GoodsMove[],
  parcel: DispatchedParcel | null,
): GoodsOut {
  const before = known ?? nothingOutOf(movesOldestFirst, parcel);
  const settled = settledOf(movesOldestFirst);
  const stillOut = settled.filter(({ units, fulfilmentState }) => units > 0 && fulfilmentState !== 'Cancelled');
  const lastSale = stillOut.at(-1);
  if (lastSale === undefined) return { ...before, outQty: 0 };
  return {
    ...before,
    outQty: unitsIn(stillOut),
    isCounted: lastSale.isCounted,
    unitCost: lastSale.unitCost,
    parcelId: parcel?.id ?? null,
    dispatchedAt: parcel?.dispatchedAt ?? lastSale.soldAt,
  };
}
