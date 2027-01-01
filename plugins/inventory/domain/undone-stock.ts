import type { CountedSince, UndoneStock, UndoneStockMove, UndoneUnits } from '@cod/shared';
import { isLeftAlone, type Movement } from './movement-types';

const MOVES: Readonly<Record<Movement['bucket'], Readonly<Record<Movement['direction'], UndoneStockMove | null>>>> = {
  shelf: { in: 'back-on-shelf', out: 'off-shelf', none: null },
  damaged: { in: null, out: 'off-damaged', none: null },
  carrier: { in: null, out: null, none: 'no-longer-missing' },
};

export function undoneStockOf(name: string, movements: readonly Movement[], writtenOffQty: number): UndoneStock {
  const moves = movements.flatMap(({ bucket, direction, quantity }): UndoneUnits[] => {
    const move = MOVES[bucket][direction];
    return move === null ? [] : [{ name, move, quantity }];
  });
  const countedSince = movements
    .filter(isLeftAlone)
    .flatMap(({ bucket }): CountedSince[] => (bucket === 'carrier' ? [] : [{ name, bucket }]));
  if (writtenOffQty > 0) moves.push({ name, move: 'no-longer-written-off', quantity: writtenOffQty });
  return { moves, countedSince };
}
