import type { ReturnLine } from '@cod/shared';
import { type GoodsMove, type PutBack, putBackBy } from './goods-out';
import type { LastShelfCounts } from './locations/shelf-counts';
import { type MovementAt, movementsAt, type ShelfPart } from './locations/shelf-parts';
import type { Movement } from './movement-types';

export type ReturnedUnits = Pick<ReturnLine, 'restockQty' | 'damagedQty' | 'missingQty'>;

export interface SentUnits {
  readonly outQty: number;
  readonly backQty: number;
  readonly putBack: PutBack;
}

export interface ReturnEffect {
  readonly shelfDelta: number;
  readonly alreadyOnShelf: number;
  readonly damagedDelta: number;
  readonly missing: number;
}

export const NOTHING_MOVED: ReturnEffect = { shelfDelta: 0, alreadyOnShelf: 0, damagedDelta: 0, missing: 0 };

export function lastPutBack(movesOldestFirst: readonly GoodsMove[], counts: LastShelfCounts): PutBack {
  const last = movesOldestFirst.findLast(({ units }) => units < 0);
  const ofLastTrip = ({ units, fulfilmentId }: GoodsMove): boolean => units < 0 && fulfilmentId === last?.fulfilmentId;
  return putBackBy(movesOldestFirst.filter(ofLastTrip), counts);
}

const foundOnShelf = (beyondOut: number, { onShelf, recountedQty }: PutBack): number =>
  onShelf.length === 0 ? 0 : Math.max(0, beyondOut - recountedQty);

export function returnEffectOf(
  { outQty, backQty, putBack }: SentUnits,
  { restockQty, damagedQty, missingQty }: ReturnedUnits,
): ReturnEffect {
  const beyondOut = (returned: number): number => Math.max(0, returned - outQty);
  const returnedNow = backQty + restockQty + damagedQty + missingQty;
  const alreadyOnShelf = foundOnShelf(beyondOut(returnedNow), putBack) - foundOnShelf(beyondOut(backQty), putBack);
  return { shelfDelta: restockQty - alreadyOnShelf, alreadyOnShelf, damagedDelta: damagedQty, missing: missingQty };
}

export interface ShelfMoves {
  readonly offQty: number;
  readonly ontoQty: number;
}

export function shelfMovesOf({ shelfDelta, alreadyOnShelf }: ReturnEffect, isLocationNamed: boolean): ShelfMoves {
  const offQty = isLocationNamed ? alreadyOnShelf : Math.max(0, -shelfDelta);
  return { offQty, ontoQty: shelfDelta + offQty };
}

export function movementsOfReturn(
  { damagedDelta, missing }: ReturnEffect,
  parts: readonly ShelfPart[],
): readonly MovementAt[] {
  const onShelf = parts.flatMap(({ units, ...at }) => {
    const direction = units > 0 ? 'in' : 'out';
    const quantity = Math.abs(units);
    return movementsAt({ reason: 'return_restocked', bucket: 'shelf', direction, quantity }, [
      { ...at, units: quantity },
    ]);
  });
  const elsewhere: readonly Movement[] = [
    { reason: 'return_damaged', bucket: 'damaged', direction: 'in', quantity: damagedDelta },
    { reason: 'return_missing', bucket: 'carrier', direction: 'none', quantity: missing },
  ];
  return [
    ...onShelf,
    ...elsewhere.filter(({ quantity }) => quantity > 0).flatMap((movement) => movementsAt(movement, [])),
  ];
}
