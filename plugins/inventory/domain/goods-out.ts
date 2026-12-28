export interface GoodsMove {
  readonly variantId: string;
  readonly units: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly fulfilmentState: string | null;
}

export interface GoodsOut {
  readonly outQty: number;
  readonly journalledNet: number;
  readonly isCounted: boolean;
  readonly unitCost: number | null;
  readonly parcelId: string | null;
  readonly dispatchedAt: Date | null;
}

export interface DispatchedParcel {
  readonly id: string;
  readonly dispatchedAt: Date | null;
}

export interface GoodsMoment {
  readonly parcel: DispatchedParcel | null;
  readonly at: Date;
}

const NEVER_OUT: GoodsOut = {
  outQty: 0,
  journalledNet: 0,
  isCounted: false,
  unitCost: null,
  parcelId: null,
  dispatchedAt: null,
};

const unitsIn = (moves: readonly GoodsMove[]): number => moves.reduce((sum, { units }) => sum + units, 0);

export function goodsOutAfter(
  known: GoodsOut | undefined,
  movesOldestFirst: readonly GoodsMove[],
  { parcel, at }: GoodsMoment,
): GoodsOut {
  const before = known ?? NEVER_OUT;
  const settled = movesOldestFirst.filter(({ fulfilmentState }) => fulfilmentState !== 'Pending');
  const journalledNet = unitsIn(settled.filter(({ isCounted }) => isCounted));
  const stillOut = settled.filter(({ units, fulfilmentState }) => units > 0 && fulfilmentState !== 'Cancelled');
  const lastSale = stillOut.at(-1);
  if (lastSale === undefined) return { ...before, outQty: 0, journalledNet };
  const shipment = before.outQty > 0 ? before : { parcelId: null, dispatchedAt: at };
  return {
    outQty: unitsIn(stillOut),
    journalledNet,
    isCounted: lastSale.isCounted,
    unitCost: lastSale.unitCost,
    parcelId: parcel?.id ?? shipment.parcelId,
    dispatchedAt: parcel?.dispatchedAt ?? shipment.dispatchedAt,
  };
}
