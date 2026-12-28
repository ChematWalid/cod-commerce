import type { GoodsPlace } from '@cod/shared';
import type { GoodsMove } from './goods-out';
import type { GoodsBack } from './ports/return-stock.port';

const unitsOut = (moves: readonly GoodsMove[], variantId: string): number =>
  moves
    .filter((move) => move.variantId === variantId && move.units > 0 && move.fulfilmentState !== 'Cancelled')
    .reduce((sum, { units }) => sum + units, 0);

const unitsBack = (back: readonly GoodsBack[], variantId: string): number =>
  back
    .filter((goods) => goods.variantId === variantId)
    .reduce((sum, goods) => sum + goods.restockedQty + goods.damagedQty + goods.writtenOffQty, 0);

/** Whether every counted unit of a returned or lost order is accounted for; a missing one is not (D6156). */
export function isNothingOut(place: GoodsPlace, moves: readonly GoodsMove[], back: readonly GoodsBack[]): boolean {
  if (place === 'lost') return true;
  if (place !== 'back' || back.some(({ missingQty }) => missingQty > 0)) return false;
  const counted = new Set(moves.filter(({ isCounted }) => isCounted).map(({ variantId }) => variantId));
  return [...counted].every((variantId) => unitsOut(moves, variantId) <= unitsBack(back, variantId));
}
