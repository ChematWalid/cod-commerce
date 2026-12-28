import type { DispatchedParcel, GoodsMove, GoodsOut } from './goods-out';
import { leftAlone, type Movement } from './movement-types';
import type { BucketCounts } from './ports/movement-recorder.port';
import type { GoodsBack } from './ports/return-stock.port';

export type LostGoods = Pick<GoodsOut, 'journalledLost' | 'journalledLostFromShelf' | 'lostEndId'>;

export const NOTHING_LOST: LostGoods = { journalledLost: 0, journalledLostFromShelf: 0, lostEndId: null };

/** What is known of the variant when its order is followed; `counts` is null while it is not counted. */
export interface FoundGoods {
  readonly moves: readonly GoodsMove[];
  readonly back: readonly GoodsBack[];
  readonly parcel: DispatchedParcel | null;
  readonly lostEndId: string | null;
  readonly counts: BucketCounts | null;
}

export interface Loss {
  readonly goods: LostGoods;
  readonly isShelfLeftAlone: boolean;
}

const broughtBack = (rows: readonly GoodsBack[]): number =>
  rows.reduce((sum, { restockedQty, damagedQty, writtenOffQty }) => sum + restockedQty + damagedQty + writtenOffQty, 0);

/** The moves by which Vendure put units of the parcel's own fulfilment back while the parcel travelled. */
const putBackTooEarly = ({ moves, parcel }: FoundGoods): readonly GoodsMove[] =>
  moves.filter(({ fulfilmentId, units, isCounted }) => fulfilmentId === parcel?.fulfilmentId && units < 0 && isCounted);

function dueOf(
  { outQty, isCounted }: GoodsOut,
  found: FoundGoods,
): { readonly carrier: number; readonly shelf: number } {
  if (!isCounted || found.lostEndId === null || found.parcel === null) return { carrier: 0, shelf: 0 };
  const returned = broughtBack(found.back);
  const returnedBeyondOut = Math.max(0, returned - outQty);
  const putBack = putBackTooEarly(found).reduce((sum, { units }) => sum - units, 0);
  return { carrier: Math.max(0, outQty - returned), shelf: Math.max(0, putBack - returnedBeyondOut) };
}

/** What of a variant is gone with a lost parcel (D6128); a shelf counted since its units moved stays as counted. */
export function lossOf(sent: GoodsOut, found: FoundGoods): Loss {
  const { carrier: journalledLost, shelf } = dueOf(sent, found);
  const { lostEndId, counts } = found;
  const isCountedSince = putBackTooEarly(found).some(({ shelfCounts }) => shelfCounts !== counts?.shelf);
  if (counts !== null && !isCountedSince) {
    return { goods: { journalledLost, journalledLostFromShelf: shelf, lostEndId }, isShelfLeftAlone: false };
  }
  const { journalledLostFromShelf } = sent;
  return {
    goods: { journalledLost, journalledLostFromShelf, lostEndId },
    isShelfLeftAlone: counts !== null && lostEndId !== sent.lostEndId && shelf !== journalledLostFromShelf,
  };
}

const changeIn = (bucket: 'carrier' | 'shelf', change: number): Movement => ({
  ...(change > 0
    ? ({ reason: 'parcel_lost', direction: 'out' } as const)
    : ({ reason: 'parcel_lost_reversed', direction: 'in' } as const)),
  bucket,
  quantity: Math.abs(change),
});

export function movementsOfLoss(before: LostGoods, { goods, isShelfLeftAlone }: Loss): readonly Movement[] {
  const moved = [
    changeIn('carrier', goods.journalledLost - before.journalledLost),
    changeIn('shelf', goods.journalledLostFromShelf - before.journalledLostFromShelf),
  ].filter(({ quantity }) => quantity > 0);
  if (!isShelfLeftAlone) return moved;
  return [...moved, leftAlone(goods.lostEndId === null ? 'parcel_lost_reversed' : 'parcel_lost', 'shelf')];
}
