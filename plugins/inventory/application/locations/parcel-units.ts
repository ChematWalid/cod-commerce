import type { GoodsSinceTheyLeft } from '../../domain/locations/found-units';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import type { StockedOrder } from '../../domain/ports/order-stock.port';
import type { OutsByParcel, PlacedMove, PlacedMoves } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';

export interface FoundUnitsOfParcel extends StockedOrder {
  readonly parcelId: string;
  readonly originId: string | null;
  readonly otherParcelIds: readonly string[];
  readonly fulfilmentId: string;
}

export interface ParcelOuts {
  readonly outs: readonly ParcelOut[];
  readonly outsOfOthers: readonly ParcelOut[];
  readonly moves: ReadonlyMap<string, readonly PlacedMove[]>;
}

export const variantsOf = (moves: readonly PlacedMove[]): readonly string[] => [
  ...new Set(moves.map(({ variantId }) => variantId)),
];

export const backIn = (moves: readonly PlacedMove[]): readonly PlacedMove[] => moves.filter(({ units }) => units < 0);

export const goodsOf = (
  { moves, ...outs }: ParcelOuts,
  variantId: string,
): Omit<GoodsSinceTheyLeft, 'counts' | 'originId'> => ({
  ...outs,
  variantId,
  movesOf: (fulfilmentId) => (moves.get(fulfilmentId) ?? []).filter((move) => move.variantId === variantId),
});

export async function parcelOutsOf(
  placed: Pick<PlacedMoves, 'ofFulfilment'>,
  store: StoreScope,
  { parcelId, otherParcelIds }: FoundUnitsOfParcel,
  read: (parcelIds: readonly string[]) => Promise<OutsByParcel>,
): Promise<ParcelOuts> {
  const outsOf = await read([parcelId, ...otherParcelIds]);
  const outs = outsOf.get(parcelId) ?? [];
  const moves = new Map<string, readonly PlacedMove[]>();
  for (const { fulfilmentId } of outs) moves.set(fulfilmentId, await placed.ofFulfilment(store, fulfilmentId));
  return { outs, outsOfOthers: otherParcelIds.flatMap((id) => outsOf.get(id) ?? []), moves };
}
