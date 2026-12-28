import {
  changesBetween,
  netPerPlace,
  type PlaceUnits,
  type Rerouted,
  reroutedIn,
  type UnitsAtPlace,
} from './locations/placed-units';

export interface GoodsMove {
  readonly variantId: string;
  readonly fulfilmentId: string;
  readonly units: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly fulfilmentState: string;
  readonly soldAt: Date;
  readonly shelfCounts: number;
  /** Empty for units that left before there were locations, and for uncounted ones. */
  readonly places: readonly UnitsAtPlace[];
}

export interface GoodsOut {
  readonly outQty: number;
  readonly journalledNet: number;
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
    journalledNet: 0,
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

export const placesAfter = (moves: readonly GoodsMove[]): PlaceUnits =>
  netPerPlace(settledOf(moves).flatMap(({ places }) => places));

function areAllTold(moves: readonly GoodsMove[], told: PlaceUnits): boolean {
  const touched = new Set(moves.flatMap(({ places }) => places.map(({ locationId }) => locationId)));
  const isEveryPlaceTouched = [...told.keys()].every((locationId) => touched.has(locationId));
  return isEveryPlaceTouched && changesBetween(told, placesAfter(moves)).length === 0;
}

export function reroutesSince(told: PlaceUnits, movesOldestFirst: readonly GoodsMove[]): readonly Rerouted[] {
  const settled = settledOf(movesOldestFirst);
  const toldCount = settled.findIndex((_move, index) => areAllTold(settled.slice(0, index), told));
  const untold = new Set(settled.slice(Math.max(0, toldCount)).map(({ fulfilmentId }) => fulfilmentId));
  return [...untold].flatMap((untoldId) => {
    const ofFulfilment = settled.filter(({ fulfilmentId }) => fulfilmentId === untoldId);
    return reroutedIn(placesAfter(ofFulfilment)) ?? [];
  });
}

export function goodsOutAfter(
  known: GoodsOut | undefined,
  movesOldestFirst: readonly GoodsMove[],
  parcel: DispatchedParcel | null,
): GoodsOut {
  const before = known ?? nothingOutOf(movesOldestFirst, parcel);
  const settled = settledOf(movesOldestFirst);
  const journalledNet = unitsIn(settled.filter(({ isCounted, places }) => isCounted && places.length === 0));
  const stillOut = settled.filter(({ units, fulfilmentState }) => units > 0 && fulfilmentState !== 'Cancelled');
  const lastSale = stillOut.at(-1);
  if (lastSale === undefined) return { ...before, outQty: 0, journalledNet };
  return {
    ...before,
    outQty: unitsIn(stillOut),
    journalledNet,
    isCounted: lastSale.isCounted,
    unitCost: lastSale.unitCost,
    parcelId: parcel?.id ?? null,
    dispatchedAt: parcel?.dispatchedAt ?? lastSale.soldAt,
  };
}
