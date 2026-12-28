import { netPerPlace, type PlaceUnits, reroutedIn, type UnitsAtPlace } from './locations/placed-units';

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

/** By the location that got units back, the closed one they had left from. */
export function closedOriginsOf(moves: readonly GoodsMove[]): ReadonlyMap<string, string> {
  const cancelled = moves.filter(({ fulfilmentState }) => fulfilmentState === 'Cancelled');
  const fulfilmentIds = [...new Set(cancelled.map(({ fulfilmentId }) => fulfilmentId))];
  const rerouted = fulfilmentIds.flatMap((id) => {
    const ofFulfilment = cancelled.filter(({ fulfilmentId }) => fulfilmentId === id);
    return reroutedIn(netPerPlace(ofFulfilment.flatMap(({ places }) => places))) ?? [];
  });
  return new Map(rerouted.map(({ closedId, locationId }) => [locationId, closedId]));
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
