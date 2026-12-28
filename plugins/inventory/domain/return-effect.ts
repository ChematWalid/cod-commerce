import type { ReturnLine } from '@cod/shared';
import type { DispatchedParcel, GoodsMove, GoodsOut } from './goods-out';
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

export function sentGoodsOf(outQty: number, backQty: number, movesOldestFirst: readonly GoodsMove[]): SentUnits {
  const lastCancellation = movesOldestFirst.filter(({ units }) => units < 0).at(-1);
  return { outQty, backQty, isBackOnShelf: lastCancellation?.isCounted ?? false };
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

export function takenBackUnheard(
  movesOldestFirst: readonly GoodsMove[],
  parcel: DispatchedParcel | null,
): GoodsOut | undefined {
  const lastSale = movesOldestFirst.filter(({ units }) => units > 0).at(-1);
  if (lastSale === undefined) return undefined;
  const { isCounted, unitCost } = lastSale;
  return {
    outQty: 0,
    journalledNet: 0,
    isCounted,
    unitCost,
    parcelId: parcel?.id ?? null,
    dispatchedAt: parcel?.dispatchedAt ?? null,
  };
}
