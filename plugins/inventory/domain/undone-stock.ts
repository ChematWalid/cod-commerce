import type { CountedSince, UndoneStock, UndoneStockMove, UndoneUnits } from '@cod/shared';
import { isLeftAlone, type Movement } from './movement-types';

const MOVES: Readonly<Record<Movement['bucket'], Readonly<Record<Movement['direction'], UndoneStockMove | null>>>> = {
  shelf: { in: 'back-on-shelf', out: 'off-shelf', none: null },
  damaged: { in: null, out: 'off-damaged', none: null },
  carrier: { in: 'no-longer-written-off', out: null, none: 'no-longer-missing' },
};

export function undoneStockOf(name: string, movements: readonly Movement[]): UndoneStock {
  const moves = movements.flatMap(({ bucket, direction, quantity }): UndoneUnits[] => {
    const move = MOVES[bucket][direction];
    return move === null ? [] : [{ name, move, quantity }];
  });
  const countedSince = movements
    .filter(isLeftAlone)
    .flatMap(({ bucket }): CountedSince[] => (bucket === 'carrier' ? [] : [{ name, bucket }]));
  return { moves, countedSince };
}
