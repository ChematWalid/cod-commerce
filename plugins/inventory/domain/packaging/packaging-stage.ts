import type { GoodsPlace } from '@cod/shared';
import type { GoodsMove } from '../goods-out';
import type { Movement } from '../movement-types';
import type { GoodsBack } from '../ports/return-stock.port';

export const PACKAGING_STAGES = ['unsent', 'away', 'restocked', 'damaged', 'lost'] as const;
export type PackagingStage = (typeof PACKAGING_STAGES)[number];

export interface OrderStanding {
  readonly place: GoodsPlace;
  readonly hasReachedBuyer: boolean;
}

const isOut = ({ units, fulfilmentState }: GoodsMove): boolean =>
  units > 0 && fulfilmentState !== 'Pending' && fulfilmentState !== 'Cancelled';

function stageOfReturned(back: readonly GoodsBack[]): PackagingStage | null {
  if (back.some(({ damagedQty, writtenOffQty }) => damagedQty + writtenOffQty > 0)) return 'damaged';
  return back.some(({ restockedQty }) => restockedQty > 0) ? 'restocked' : null;
}

export function stageOf(
  { place, hasReachedBuyer }: OrderStanding,
  moves: readonly GoodsMove[],
  back: readonly GoodsBack[],
): PackagingStage {
  if (hasReachedBuyer) return 'away';
  if (place === 'lost') return 'lost';
  const returned = place === 'back' ? stageOfReturned(back) : null;
  return returned ?? (moves.some(isOut) ? 'away' : 'unsent');
}

interface StageMovements {
  readonly entered: Movement;
  readonly left: Movement;
}

const ONE = 1;
const MOVEMENTS_FROM_AWAY: Readonly<Record<Exclude<PackagingStage, 'away'>, StageMovements>> = {
  unsent: {
    entered: { reason: 'dispatch_cancelled', bucket: 'shelf', direction: 'in', quantity: ONE },
    left: { reason: 'order_dispatched', bucket: 'shelf', direction: 'out', quantity: ONE },
  },
  restocked: {
    entered: { reason: 'return_restocked', bucket: 'shelf', direction: 'in', quantity: ONE },
    left: { reason: 'return_reversed', bucket: 'shelf', direction: 'out', quantity: ONE },
  },
  damaged: {
    entered: { reason: 'return_damaged', bucket: 'damaged', direction: 'in', quantity: ONE },
    left: { reason: 'return_reversed', bucket: 'damaged', direction: 'out', quantity: ONE },
  },
  lost: {
    entered: { reason: 'parcel_lost', bucket: 'damaged', direction: 'in', quantity: ONE },
    left: { reason: 'parcel_lost_reversed', bucket: 'damaged', direction: 'out', quantity: ONE },
  },
};

export function movementsBetween(from: PackagingStage, to: PackagingStage): readonly Movement[] {
  if (from === to) return [];
  return [
    ...(from === 'away' ? [] : [MOVEMENTS_FROM_AWAY[from].left]),
    ...(to === 'away' ? [] : [MOVEMENTS_FROM_AWAY[to].entered]),
  ];
}
