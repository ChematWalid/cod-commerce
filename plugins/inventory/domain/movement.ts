import {
  STOCK_ITEM_NAME_MAX,
  stockMovementRecordedPayloadSchema,
  type StockMovementRecordedPayload,
  type StockReason,
} from '@cod/shared';
import { DamagedBelowZeroError, MovementNotAllowedError } from './errors';

export type StockBucket = StockMovementRecordedPayload['bucket'];
export type StockDirection = StockMovementRecordedPayload['direction'];

export const STOCK_BUCKETS: readonly StockBucket[] = stockMovementRecordedPayloadSchema.shape.bucket.options;
export const STOCK_DIRECTIONS: readonly StockDirection[] = stockMovementRecordedPayloadSchema.shape.direction.options;

export interface Movement {
  readonly reason: StockReason;
  readonly bucket: StockBucket;
  readonly direction: StockDirection;
  readonly quantity: number;
}

type AllowedDirections = Partial<Readonly<Record<StockBucket, readonly StockDirection[]>>>;

const ALLOWED: Readonly<Record<StockReason, AllowedDirections>> = {
  received: { shelf: ['in', 'none'] },
  correction: { shelf: ['in', 'out'] },
  stock_count: { shelf: ['in', 'out', 'none'] },
  damaged: { shelf: ['in', 'out'], damaged: ['in', 'out'] },
  theft_or_loss: { shelf: ['in', 'out'] },
  promotion_or_gift: { shelf: ['in', 'out'] },
  order_dispatched: { shelf: ['out'] },
  dispatch_cancelled: { shelf: ['in'] },
  return_restocked: { shelf: ['in', 'out'] },
  return_damaged: { damaged: ['in'] },
  return_missing: { carrier: ['none'] },
  price_change: { shelf: ['none'] },
  parcel_lost: { shelf: ['out'], carrier: ['out'] },
  parcel_lost_reversed: { shelf: ['in'], carrier: ['in'] },
  missing_found: { shelf: ['in'] },
  missing_damaged: { damaged: ['in'] },
  missing_written_off: { carrier: ['out'] },
};

const REASONS_VENDURE_ALREADY_COUNTED: readonly StockReason[] = ['order_dispatched', 'dispatch_cancelled'];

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

const signedQuantity = ({ direction, quantity }: Movement): number => {
  if (direction === 'none') return 0;
  return direction === 'in' ? quantity : -quantity;
};

export const shelfChangeOf = (movement: Movement): number =>
  movement.bucket !== 'shelf' || REASONS_VENDURE_ALREADY_COUNTED.includes(movement.reason)
    ? 0
    : signedQuantity(movement);

export const damagedChangeOf = (movement: Movement): number =>
  movement.bucket === 'damaged' ? signedQuantity(movement) : 0;

export function damagedAfter(damaged: number, change: number): number {
  const after = damaged + change;
  if (after < 0) throw new DamagedBelowZeroError(damaged, change);
  return after;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function eventItemName(name: string): string {
  const firstCharacterCut = graphemes.segment(name).containing(STOCK_ITEM_NAME_MAX);
  return name.slice(0, firstCharacterCut?.index);
}
