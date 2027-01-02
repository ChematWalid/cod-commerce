import { isCountReason, STOCK_ITEM_NAME_MAX, STOCK_TOTAL_MAX, type StockReason } from '@cod/shared';
import { DamagedBelowZeroError, MovementNotAllowedError, StockTotalTooLargeError } from './errors';
import type { Movement, StockBucket, StockDirection } from './movement-types';

type AllowedDirections = Partial<Readonly<Record<StockBucket, readonly StockDirection[]>>>;

const ALLOWED: Readonly<Record<StockReason, AllowedDirections>> = {
  received: { shelf: ['in', 'none'] },
  correction: { shelf: ['in', 'out', 'none'] },
  stock_count: { shelf: ['in', 'out', 'none'] },
  damaged: { shelf: ['in', 'out'], damaged: ['in', 'out'] },
  theft_or_loss: { shelf: ['in', 'out'] },
  promotion_or_gift: { shelf: ['in', 'out'] },
  order_dispatched: { shelf: ['out'] },
  dispatch_cancelled: { shelf: ['in'] },
  return_restocked: { shelf: ['in', 'out'] },
  return_damaged: { damaged: ['in'] },
  return_missing: { carrier: ['none'] },
  return_reversed: { shelf: ['in', 'out', 'none'], damaged: ['out', 'none'], carrier: ['in', 'none'] },
  price_change: { shelf: ['none'] },
  parcel_lost: { shelf: ['out', 'none'], carrier: ['out'] },
  parcel_lost_reversed: { shelf: ['in', 'none'], carrier: ['in'] },
  missing_found: { shelf: ['in'] },
  missing_damaged: { damaged: ['in'] },
  missing_written_off: { carrier: ['in', 'out'] },
  transfer: { shelf: ['in', 'out'] },
  moved_to_option: { shelf: ['in', 'out'], damaged: ['in', 'out'] },
  entry_corrected: { shelf: ['in', 'out', 'none'] },
  found_after_count: { shelf: ['in'] },
};

const REASONS_VENDURE_ALREADY_COUNTED: readonly StockReason[] = ['order_dispatched', 'dispatch_cancelled'];
const REASONS_THAT_KEEP_THE_TOTAL: readonly StockReason[] = [...REASONS_VENDURE_ALREADY_COUNTED, 'transfer'];

const hasAllowedQuantity = ({ bucket, direction, quantity }: Movement): boolean => {
  if (!Number.isSafeInteger(quantity) || quantity < 0) return false;
  if (quantity === 0) return direction === 'none';
  return direction !== 'none' || bucket === 'carrier';
};

export function assertMovementAllowed(movement: Movement): void {
  const directions = ALLOWED[movement.reason][movement.bucket] ?? [];
  if (!directions.includes(movement.direction) || !hasAllowedQuantity(movement)) {
    throw new MovementNotAllowedError(movement);
  }
}

export const countsTheShelf = ({ bucket, reason }: Movement): boolean => bucket === 'shelf' && isCountReason(reason);

export const isStockEntry = ({ reason, direction }: Movement): boolean => reason === 'received' && direction === 'in';

export const isPurchase = (movement: Movement & { readonly unitCost: number | null }): boolean =>
  isStockEntry(movement) && movement.unitCost !== null && movement.unitCost > 0;

export const isMended = ({ bucket, direction, reason }: Movement): boolean =>
  reason === 'damaged' && bucket === 'shelf' && direction === 'in';

export const signedQuantity = ({ direction, quantity }: Movement): number => {
  if (direction === 'none') return 0;
  return direction === 'in' ? quantity : -quantity;
};

export const leavesCountsAlone = ({ bucket, reason, quantity }: Movement): boolean =>
  bucket === 'carrier' ||
  REASONS_VENDURE_ALREADY_COUNTED.includes(reason) ||
  (reason === 'entry_corrected' && quantity === 0);

export const shelfChangeOf = (movement: Movement): number =>
  movement.bucket !== 'shelf' || REASONS_THAT_KEEP_THE_TOTAL.includes(movement.reason) ? 0 : signedQuantity(movement);

export const damagedChangeOf = (movement: Movement): number =>
  movement.bucket === 'damaged' ? signedQuantity(movement) : 0;

export function totalAfter(total: number, change: number): number {
  const after = total + change;
  if (after > STOCK_TOTAL_MAX) throw new StockTotalTooLargeError();
  return after;
}

export function damagedAfter(damaged: number, change: number): number {
  const after = totalAfter(damaged, change);
  if (after < 0) throw new DamagedBelowZeroError(damaged, change);
  return after;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function eventItemName(name: string): string {
  const firstCharacterCut = graphemes.segment(name).containing(STOCK_ITEM_NAME_MAX);
  return name.slice(0, firstCharacterCut?.index);
}
