export interface GoodsMove {
  readonly variantId: string;
  readonly fulfilmentId: string;
  readonly units: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly fulfilmentState: string;
  readonly soldAt: Date;
  /** How often the shelf had been counted when the units moved. */
  readonly shelfCounts: number;
}

export interface GoodsOut {
  readonly outQty: number;
  readonly journalledNet: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly parcelId: string | null;
  readonly dispatchedAt: Date | null;
  readonly journalledLost: number;
  /** Units lost with the parcel that Vendure had put back on the shelf. */
  readonly journalledLostFromShelf: number;
  /** The end whose loss was journalled last; null once it was corrected. */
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

export function goodsOutAfter(
  known: GoodsOut | undefined,
  movesOldestFirst: readonly GoodsMove[],
  parcel: DispatchedParcel | null,
): GoodsOut {
  const before = known ?? nothingOutOf(movesOldestFirst, parcel);
  const settled = movesOldestFirst.filter(({ fulfilmentState }) => fulfilmentState !== 'Pending');
  const journalledNet = unitsIn(settled.filter(({ isCounted }) => isCounted));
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
