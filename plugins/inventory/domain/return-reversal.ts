import { leftAlone, type Movement } from './movement-types';
import type { BucketCounts } from './ports/movement-recorder.port';
import type { GoodsBack } from './ports/return-stock.port';

export type ReturnMoves = Pick<
  GoodsBack,
  'shelfMoved' | 'damagedMoved' | 'missingQty' | 'shelfCounts' | 'damagedCounts'
>;

export interface StockNow {
  readonly damagedQty: number;
  readonly mendedSinceCount: number;
  readonly counts: BucketCounts;
}

const REASON = 'return_reversed';

const offShelf = (units: number): Movement => ({
  reason: REASON,
  bucket: 'shelf',
  direction: units > 0 ? 'out' : 'in',
  quantity: Math.abs(units),
});

export function movementsOfReversal(
  moved: ReturnMoves,
  { damagedQty, mendedSinceCount, counts }: StockNow,
): readonly Movement[] {
  const isDamagedCounted = moved.damagedCounts !== counts.damaged;
  const offDamaged = isDamagedCounted ? 0 : Math.min(moved.damagedMoved, damagedQty);
  const mended = isDamagedCounted ? 0 : moved.damagedMoved - offDamaged;
  const mendedUncounted = Math.min(mended, mendedSinceCount);
  const isShelfCounted = moved.shelfCounts !== counts.shelf;
  const shelf = offShelf((isShelfCounted ? 0 : moved.shelfMoved) + mendedUncounted);
  const isShelfLeftAlone = (isShelfCounted && moved.shelfMoved !== 0) || mendedUncounted < mended;
  const damaged: Movement = { reason: REASON, bucket: 'damaged', direction: 'out', quantity: offDamaged };
  const missing: Movement = { reason: REASON, bucket: 'carrier', direction: 'none', quantity: moved.missingQty };
  const isMoved = ({ quantity }: Movement): boolean => quantity > 0;
  return [
    ...[shelf].filter(isMoved),
    ...(isShelfLeftAlone ? [leftAlone(REASON, 'shelf')] : []),
    ...(isDamagedCounted && moved.damagedMoved > 0 ? [leftAlone(REASON, 'damaged')] : []),
    ...[damaged, missing].filter(isMoved),
  ];
}
