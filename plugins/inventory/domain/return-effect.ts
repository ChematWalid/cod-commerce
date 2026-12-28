import type { ReturnLine } from '@cod/shared';
import type { GoodsMove } from './goods-out';
import { netPerPlace, type PlaceUnits } from './locations/placed-units';
import type { Movement } from './movement-types';

export type ReturnedUnits = Pick<ReturnLine, 'restockQty' | 'damagedQty' | 'missingQty'>;

export interface SentUnits {
  readonly outQty: number;
  readonly backQty: number;
  readonly isBackOnShelf: boolean;
}

export interface ReturnEffect {
  readonly shelfDelta: number;
  readonly damagedDelta: number;
  readonly missing: number;
}

export const NOTHING_MOVED: ReturnEffect = { shelfDelta: 0, damagedDelta: 0, missing: 0 };

const lastCancellationIn = (movesOldestFirst: readonly GoodsMove[]): GoodsMove | undefined =>
  movesOldestFirst.findLast(({ units }) => units < 0);

export const putBackAt = (movesOldestFirst: readonly GoodsMove[]): PlaceUnits =>
  netPerPlace(
    (lastCancellationIn(movesOldestFirst)?.places ?? []).map(({ locationId, units }) => ({
      locationId,
      units: -units,
    })),
  );

export function sentGoodsOf(
  outQty: number,
  backQty: number,
  movesOldestFirst: readonly GoodsMove[],
  shelfCounts: number,
): SentUnits {
  const lastCancellation = lastCancellationIn(movesOldestFirst);
  const isBackOnShelf = lastCancellation?.isCounted === true && lastCancellation.shelfCounts === shelfCounts;
  return { outQty, backQty, isBackOnShelf };
}

export function returnEffectOf(
  { outQty, backQty, isBackOnShelf }: SentUnits,
  { restockQty, damagedQty, missingQty }: ReturnedUnits,
): ReturnEffect {
  const stillOut = Math.max(0, outQty - backQty);
  const beyondOut = Math.max(0, restockQty + damagedQty + missingQty - stillOut);
  const alreadyOnShelf = isBackOnShelf ? beyondOut : 0;
  return { shelfDelta: restockQty - alreadyOnShelf, damagedDelta: damagedQty, missing: missingQty };
}

export function movementsOfReturn({ shelfDelta, damagedDelta, missing }: ReturnEffect): readonly Movement[] {
  const movements: readonly Movement[] = [
    {
      reason: 'return_restocked',
      bucket: 'shelf',
      direction: shelfDelta > 0 ? 'in' : 'out',
      quantity: Math.abs(shelfDelta),
    },
    { reason: 'return_damaged', bucket: 'damaged', direction: 'in', quantity: damagedDelta },
    { reason: 'return_missing', bucket: 'carrier', direction: 'none', quantity: missing },
  ];
  return movements.filter(({ quantity }) => quantity > 0);
}
