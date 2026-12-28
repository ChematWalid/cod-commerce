import { leftAlone, type Movement } from './movement-types';
import type { BucketCounts } from './ports/movement-recorder.port';
import type { GoodsBack } from './ports/return-stock.port';

export type ReturnMoves = Pick<
  GoodsBack,
  'shelfMoved' | 'damagedMoved' | 'missingQty' | 'shelfCounts' | 'damagedCounts'
>;

export interface StockNow {
  readonly damagedQty: number;
  readonly counts: BucketCounts;
}

const REASON = 'return_reversed';

const offShelf = (units: number): Movement => ({
  reason: REASON,
  bucket: 'shelf',
  direction: units > 0 ? 'out' : 'in',
  quantity: Math.abs(units),
});

/**
 * The opposite of what a return moved, but for a bucket that was counted since. Damaged units leave their bucket by
 * hand only for the shelf, so those no longer there come off the shelf.
 */
export function movementsOfReversal(moved: ReturnMoves, { damagedQty, counts }: StockNow): readonly Movement[] {
  const isDamagedCounted = moved.damagedCounts !== counts.damaged;
  const offDamaged = isDamagedCounted ? 0 : Math.min(moved.damagedMoved, damagedQty);
  const sinceOnShelf = isDamagedCounted ? 0 : moved.damagedMoved - offDamaged;
  const shelf = offShelf(moved.shelfMoved + sinceOnShelf);
  const damaged: Movement = { reason: REASON, bucket: 'damaged', direction: 'out', quantity: offDamaged };
  const missing: Movement = { reason: REASON, bucket: 'carrier', direction: 'none', quantity: moved.missingQty };
  return [
    ...(shelf.quantity === 0 ? [] : [moved.shelfCounts === counts.shelf ? shelf : leftAlone(REASON, 'shelf')]),
    ...(isDamagedCounted && moved.damagedMoved > 0 ? [leftAlone(REASON, 'damaged')] : []),
    ...[damaged, missing].filter(({ quantity }) => quantity > 0),
  ];
}
