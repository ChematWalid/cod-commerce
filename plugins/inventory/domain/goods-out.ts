import {
  netPerPlace,
  type PlaceUnits,
  type Rerouted,
  reroutedIn,
  rowsOf,
  type UnitsAtPlace,
} from './locations/placed-units';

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
  /** Whether the stock history has it. */
  readonly isTold: boolean;
  /** Empty for units that left before there were locations, and for uncounted ones. */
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

const unitsIn = (moves: readonly GoodsMove[]): number => moves.reduce((sum, { units }) => sum + units, 0);

const settledOf = (moves: readonly GoodsMove[]): readonly GoodsMove[] =>
  moves.filter(({ fulfilmentState }) => fulfilmentState !== 'Pending');

export const untoldOf = (moves: readonly GoodsMove[]): readonly GoodsMove[] =>
  settledOf(moves).filter(({ isTold }) => !isTold);

const isBackAfterANewerCount = (sale: GoodsMove, untold: readonly GoodsMove[]): boolean =>
  untold.some(
    ({ units, isCounted, fulfilmentId, shelfCounts }) =>
      units < 0 && isCounted && fulfilmentId === sale.fulfilmentId && shelfCounts > sale.shelfCounts,
  );

function movesToTell(moves: readonly GoodsMove[]): readonly GoodsMove[] {
  const untold = untoldOf(moves);
  return untold.filter((move) => move.isCounted && (move.units < 0 || !isBackAfterANewerCount(move, untold)));
}

export const unplacedUnitsToTell = (moves: readonly GoodsMove[]): number =>
  unitsIn(movesToTell(moves).filter(({ places }) => places.length === 0));

export const placedUnitsToTell = (moves: readonly GoodsMove[]): PlaceUnits =>
  netPerPlace(movesToTell(moves).flatMap(({ places }) => places));

/** Where the units that are out left from. */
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
