import { type DispatchedParcel, type GoodsMove, type GoodsOut, putBackBy } from './goods-out';
import { isPlaced, negated, netPerPlace, type PlaceUnits, type UnitsAtPlace, unitsIn } from './locations/placed-units';
import { isCountedAfter } from './locations/shelf-counts';
import { leftAlone, type Movement } from './movement-types';
import type { BucketCounts } from './ports/movement-recorder.port';
import type { LostPlace } from './ports/order-stock.port';
import type { GoodsBack } from './ports/return-stock.port';

export type LostGoods = Pick<GoodsOut, 'journalledLost' | 'journalledLostFromShelf' | 'lostEndId'>;

export const NOTHING_LOST: LostGoods = { journalledLost: 0, journalledLostFromShelf: 0, lostEndId: null };

export interface FoundGoods {
  readonly moves: readonly GoodsMove[];
  readonly back: readonly GoodsBack[];
  readonly parcel: DispatchedParcel | null;
  readonly lostEndId: string | null;
  readonly lostPlaces: readonly LostPlace[];
  readonly counts: BucketCounts | null;
}

export interface LossPlaces {
  readonly putBackAt: PlaceUnits;
  readonly takenFrom: readonly UnitsAtPlace[];
  readonly shelfCounts: number;
}

export interface Loss {
  readonly goods: LostGoods;
  readonly isShelfLeftAlone: boolean;
  readonly places: LossPlaces;
}

const NO_PLACES: LossPlaces = { putBackAt: new Map(), takenFrom: [], shelfCounts: 0 };

export const lossUnchanged = (goods: LostGoods): Loss => ({ goods, isShelfLeftAlone: false, places: NO_PLACES });

const broughtBack = (rows: readonly GoodsBack[]): number =>
  rows.reduce((sum, { restockedQty, damagedQty, writtenOffQty }) => sum + restockedQty + damagedQty + writtenOffQty, 0);

const putBackTooEarly = ({ moves, parcel }: FoundGoods): readonly GoodsMove[] =>
  moves.filter(({ fulfilmentId, units, isCounted }) => fulfilmentId === parcel?.fulfilmentId && units < 0 && isCounted);

interface Due {
  readonly carrier: number;
  readonly shelf: number;
  readonly returnedBeyondOut: number;
}

function dueOf({ outQty, isCounted }: GoodsOut, found: FoundGoods): Due {
  if (!isCounted || found.lostEndId === null || found.parcel === null) {
    return { carrier: 0, shelf: 0, returnedBeyondOut: 0 };
  }
  const returned = broughtBack(found.back);
  const returnedBeyondOut = Math.max(0, returned - outQty);
  const putBack = -unitsIn(putBackTooEarly(found));
  const [carrier, shelf] = [Math.max(0, outQty - returned), Math.max(0, putBack - returnedBeyondOut)];
  return { carrier, shelf, returnedBeyondOut };
}

export function lossOf(sent: GoodsOut, found: FoundGoods): Loss {
  const { carrier: journalledLost, shelf: due, returnedBeyondOut } = dueOf(sent, found);
  const { lostEndId, counts, lostPlaces } = found;
  const { journalledLostFromShelf: before } = sent;
  if (counts === null) return lossUnchanged({ journalledLost, journalledLostFromShelf: before, lostEndId });

  const { onShelf, recountedQty } = putBackBy(putBackTooEarly(found), counts.lastShelfCounts);
  const takenFrom = lostPlaces.filter(
    ({ locationId, shelfCounts }) => !isCountedAfter(counts.lastShelfCounts, locationId, shelfCounts),
  );
  const returnedFromShelf = Math.max(0, returnedBeyondOut - recountedQty);
  const canTake = Math.max(0, unitsIn(onShelf) - returnedFromShelf - unitsIn(takenFrom));
  const change = due > before ? Math.min(due - before, canTake) : -Math.min(before - due, unitsIn(takenFrom));
  const journalledLostFromShelf = before + change;
  return {
    goods: { journalledLost, journalledLostFromShelf, lostEndId },
    isShelfLeftAlone: lostEndId !== sent.lostEndId && due !== journalledLostFromShelf,
    places: {
      putBackAt: netPerPlace([...onShelf.filter(isPlaced), ...negated(takenFrom)]),
      takenFrom,
      shelfCounts: counts.shelf,
    },
  };
}

const changeIn = (bucket: 'carrier' | 'shelf', change: number): Movement => ({
  ...(change > 0
    ? ({ reason: 'parcel_lost', direction: 'out' } as const)
    : ({ reason: 'parcel_lost_reversed', direction: 'in' } as const)),
  bucket,
  quantity: Math.abs(change),
});

export function movementsOfLoss(
  before: LostGoods,
  { goods, isShelfLeftAlone }: Omit<Loss, 'places'>,
): readonly Movement[] {
  const moved = [
    changeIn('carrier', goods.journalledLost - before.journalledLost),
    changeIn('shelf', goods.journalledLostFromShelf - before.journalledLostFromShelf),
  ].filter(({ quantity }) => quantity > 0);
  if (!isShelfLeftAlone) return moved;
  return [...moved, leftAlone(goods.lostEndId === null ? 'parcel_lost_reversed' : 'parcel_lost', 'shelf')];
}
