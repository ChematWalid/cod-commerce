import { negated, netPerPlace, rowsOf, type UnitsAtPlace, type UnitsFor, unitsIn } from './locations/placed-units';
import { isCountedAfter, type LastShelfCounts } from './locations/shelf-counts';
import { atMost } from './locations/shelf-parts';
import { leftAlone, type Movement } from './movement-types';
import type { BucketCounts, DamagedGoods } from './ports/movement-recorder.port';
import type { GoodsBack } from './ports/return-stock.port';

export type ReturnMoves = Pick<
  GoodsBack,
  'shelfMoved' | 'shelfPlaces' | 'damagedMoved' | 'missingQty' | 'shelfCounts' | 'damagedCounts'
>;

export interface StockNow extends DamagedGoods {
  readonly counts: BucketCounts;
}

export interface Reversal {
  readonly movements: readonly Movement[];
  readonly backOnShelf: readonly UnitsFor[];
  readonly offShelf: readonly UnitsFor[];
  readonly mendedTaken: readonly UnitsAtPlace[];
  readonly stockAfter: StockNow;
}

const REASON = 'return_reversed';

const movedOnShelf = ({ shelfMoved, shelfPlaces }: ReturnMoves): readonly UnitsFor[] => {
  if (shelfPlaces.length > 0) return shelfPlaces;
  return shelfMoved === 0 ? [] : [{ locationId: null, units: shelfMoved }];
};

const withoutCarried = (places: readonly UnitsFor[]): readonly UnitsFor[] => {
  const net = unitsIn(places);
  let left = Math.abs(net);
  return places
    .filter(({ units }) => Math.sign(units) === Math.sign(net))
    .map(({ locationId, units }) => {
      const part = Math.min(left, Math.abs(units));
      left -= part;
      return { locationId, units: part * Math.sign(net) };
    })
    .filter(({ units }) => units !== 0);
};

function shelfReversalOf(moved: ReturnMoves, mendedTaken: readonly UnitsAtPlace[], lastCounts: LastShelfCounts) {
  const onShelf = movedOnShelf(moved);
  const isCounted = ({ locationId }: UnitsFor): boolean => isCountedAfter(lastCounts, locationId, moved.shelfCounts);
  const isAnyCounted = onShelf.some(isCounted);
  const notCounted = (isAnyCounted ? withoutCarried(onShelf) : onShelf).filter((places) => !isCounted(places));
  const net = rowsOf(netPerPlace<string | null>([...notCounted, ...mendedTaken]));
  return {
    backOnShelf: negated(net.filter(({ units }) => units < 0)),
    offShelf: net.filter(({ units }) => units > 0),
    isAnyCounted,
  };
}

export function movementsOfReversal(moved: ReturnMoves, { damagedQty, mendedAt, counts }: StockNow): Reversal {
  const isDamagedCounted = moved.damagedCounts !== counts.damaged;
  const damagedTaken = isDamagedCounted ? 0 : Math.min(moved.damagedMoved, damagedQty);
  const mended = isDamagedCounted ? 0 : moved.damagedMoved - damagedTaken;
  const mendedTaken = atMost(mended, mendedAt);
  const { backOnShelf, offShelf, isAnyCounted } = shelfReversalOf(moved, mendedTaken, counts.lastShelfCounts);
  const isShelfLeftAlone = isAnyCounted || unitsIn(mendedTaken) < mended;
  const isMoved = ({ quantity }: Movement): boolean => quantity > 0;
  const onShelf: readonly Movement[] = [
    { reason: REASON, bucket: 'shelf', direction: 'in', quantity: unitsIn(backOnShelf) },
    { reason: REASON, bucket: 'shelf', direction: 'out', quantity: unitsIn(offShelf) },
  ];
  const elsewhere: readonly Movement[] = [
    { reason: REASON, bucket: 'damaged', direction: 'out', quantity: damagedTaken },
    { reason: REASON, bucket: 'carrier', direction: 'none', quantity: moved.missingQty },
  ];
  const movements = [
    ...onShelf.filter(isMoved),
    ...(isShelfLeftAlone ? [leftAlone(REASON, 'shelf')] : []),
    ...(isDamagedCounted && moved.damagedMoved > 0 ? [leftAlone(REASON, 'damaged')] : []),
    ...elsewhere.filter(isMoved),
  ];
  const mendedLeft = rowsOf(netPerPlace([...mendedAt, ...negated(mendedTaken)]));
  const stockAfter = { damagedQty: damagedQty - damagedTaken, mendedAt: mendedLeft, counts };
  return { movements, backOnShelf, offShelf, mendedTaken, stockAfter };
}
