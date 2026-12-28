import type { DispatchedParcel, GoodsMove, GoodsOut } from './goods-out';
import type { Movement } from './movement-types';
import type { GoodsBack } from './ports/return-stock.port';

export type LostGoods = Pick<GoodsOut, 'journalledLost' | 'journalledLostFromShelf'>;

export const NOTHING_LOST: LostGoods = { journalledLost: 0, journalledLostFromShelf: 0 };

const broughtBack = (rows: readonly GoodsBack[]): number =>
  rows.reduce((sum, { restockedQty, damagedQty, writtenOffQty }) => sum + restockedQty + damagedQty + writtenOffQty, 0);

/** Units of the parcel's own fulfilment that Vendure put back on the shelf while the parcel travelled. */
const putBackTooEarly = (moves: readonly GoodsMove[], { fulfilmentId }: DispatchedParcel): number =>
  -moves
    .filter((move) => move.fulfilmentId === fulfilmentId && move.units < 0 && move.isCounted)
    .reduce((sum, { units }) => sum + units, 0);

/** What of a variant is gone with a lost parcel (D6128). */
export function lostGoodsOf(
  { outQty, isCounted }: GoodsOut,
  {
    moves,
    back,
    parcel,
  }: {
    readonly moves: readonly GoodsMove[];
    readonly back: readonly GoodsBack[];
    readonly parcel: DispatchedParcel;
  },
): LostGoods {
  if (!isCounted) return NOTHING_LOST;
  const returned = broughtBack(back);
  const returnedBeyondOut = Math.max(0, returned - outQty);
  return {
    journalledLost: Math.max(0, outQty - returned),
    journalledLostFromShelf: Math.max(0, putBackTooEarly(moves, parcel) - returnedBeyondOut),
  };
}

const changeIn = (bucket: 'carrier' | 'shelf', change: number): Movement => ({
  ...(change > 0
    ? ({ reason: 'parcel_lost', direction: 'out' } as const)
    : ({ reason: 'parcel_lost_reversed', direction: 'in' } as const)),
  bucket,
  quantity: Math.abs(change),
});

export const movementsOfLoss = (before: LostGoods, after: LostGoods): readonly Movement[] =>
  [
    changeIn('carrier', after.journalledLost - before.journalledLost),
    changeIn('shelf', after.journalledLostFromShelf - before.journalledLostFromShelf),
  ].filter(({ quantity }) => quantity > 0);
