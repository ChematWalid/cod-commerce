import type { SettlementOutcome } from '@cod/shared';
import { negated, netPerPlace, rowsOf, type UnitsAtPlace, type UnitsFor, unitsIn } from './locations/placed-units';
import { isCountedAfter } from './locations/shelf-counts';
import { atMost } from './locations/shelf-parts';
import { journalledLossOf } from './missing-units';
import { leftAlone, type Movement } from './movement-types';
import type { BucketCounts, DamagedGoods } from './ports/movement-recorder.port';
import type { GoodsBack, SettledUnits } from './ports/return-stock.port';

export type ReturnMoves = Pick<
  GoodsBack,
  'shelfMoved' | 'shelfPlaces' | 'damagedMoved' | 'missingQty' | 'shelfCounts' | 'damagedCounts' | 'settled'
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

const settledAs = ({ settled }: ReturnMoves, outcome: SettlementOutcome): readonly SettledUnits[] =>
  settled.filter((units) => units.isCounted && units.outcome === outcome);

interface OntoShelf {
  readonly notCounted: readonly UnitsFor[];
  readonly isAnyCounted: boolean;
}

function returnedToShelf(moved: ReturnMoves, { lastShelfCounts }: BucketCounts): OntoShelf {
  const onShelf = movedOnShelf(moved);
  const isCounted = ({ locationId }: UnitsFor): boolean =>
    isCountedAfter(lastShelfCounts, locationId, moved.shelfCounts);
  const isAnyCounted = onShelf.some(isCounted);
  const notCounted = (isAnyCounted ? withoutCarried(onShelf) : onShelf).filter((places) => !isCounted(places));
  return { notCounted, isAnyCounted };
}

function foundSince(moved: ReturnMoves, { lastShelfCounts }: BucketCounts): OntoShelf {
  const found = settledAs(moved, 'restock');
  const notCounted = found
    .filter(({ locationId, shelfCounts }) => !isCountedAfter(lastShelfCounts, locationId, shelfCounts))
    .map(({ locationId, quantity: units }) => ({ locationId, units }));
  return { notCounted, isAnyCounted: notCounted.length < found.length };
}

function shelfReversalOf(moved: ReturnMoves, mendedTaken: readonly UnitsAtPlace[], counts: BucketCounts) {
  const [returned, found] = [returnedToShelf(moved, counts), foundSince(moved, counts)];
  const notCounted = [...returned.notCounted, ...found.notCounted];
  const net = rowsOf(netPerPlace<string | null>([...notCounted, ...mendedTaken]));
  return {
    backOnShelf: negated(net.filter(({ units }) => units < 0)),
    offShelf: net.filter(({ units }) => units > 0),
    isAnyCounted: returned.isAnyCounted || found.isAnyCounted,
  };
}

function damagedReversalOf(moved: ReturnMoves, { damagedQty, counts }: StockNow) {
  const own = { quantity: moved.damagedMoved, damagedCounts: moved.damagedCounts };
  const broken = [own, ...settledAs(moved, 'damaged')].filter(({ quantity }) => quantity > 0);
  const notCounted = broken.filter(({ damagedCounts }) => damagedCounts === counts.damaged);
  const units = notCounted.reduce((sum, { quantity }) => sum + quantity, 0);
  const taken = Math.min(units, damagedQty);
  return { taken, mended: units - taken, isAnyCounted: notCounted.length < broken.length };
}

export function lossUndoneBy({ settled }: Pick<GoodsBack, 'settled'>): readonly Movement[] {
  const quantity = journalledLossOf(settled);
  return quantity > 0 ? [{ reason: REASON, bucket: 'carrier', direction: 'in', quantity }] : [];
}

export function movementsOfReversal(moved: ReturnMoves, now: StockNow): Reversal {
  const { damagedQty, mendedAt, counts } = now;
  const damaged = damagedReversalOf(moved, now);
  const mendedTaken = atMost(damaged.mended, mendedAt);
  const { backOnShelf, offShelf, isAnyCounted } = shelfReversalOf(moved, mendedTaken, counts);
  const isShelfLeftAlone = isAnyCounted || unitsIn(mendedTaken) < damaged.mended;
  const isMoved = ({ quantity }: Movement): boolean => quantity > 0;
  const onShelf: readonly Movement[] = [
    { reason: REASON, bucket: 'shelf', direction: 'in', quantity: unitsIn(backOnShelf) },
    { reason: REASON, bucket: 'shelf', direction: 'out', quantity: unitsIn(offShelf) },
  ];
  const elsewhere: readonly Movement[] = [
    { reason: REASON, bucket: 'damaged', direction: 'out', quantity: damaged.taken },
    { reason: REASON, bucket: 'carrier', direction: 'none', quantity: moved.missingQty },
  ];
  const movements = [
    ...onShelf.filter(isMoved),
    ...(isShelfLeftAlone ? [leftAlone(REASON, 'shelf')] : []),
    ...(damaged.isAnyCounted ? [leftAlone(REASON, 'damaged')] : []),
    ...elsewhere.filter(isMoved),
  ];
  const mendedLeft = rowsOf(netPerPlace([...mendedAt, ...negated(mendedTaken)]));
  const stockAfter = { damagedQty: damagedQty - damaged.taken, mendedAt: mendedLeft, counts };
  return { movements, backOnShelf, offShelf, mendedTaken, stockAfter };
}
