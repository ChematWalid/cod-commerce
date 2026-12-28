import type { StockMovementRecordedPayload, StockReason } from '@cod/shared';

export type StockBucket = StockMovementRecordedPayload['bucket'];
export type StockDirection = StockMovementRecordedPayload['direction'];

export interface Movement {
  readonly reason: StockReason;
  readonly bucket: StockBucket;
  readonly direction: StockDirection;
  readonly quantity: number;
}

export const leftAlone = (reason: StockReason, bucket: StockBucket): Movement => ({
  reason,
  bucket,
  direction: 'none',
  quantity: 0,
});
export const isLeftAlone = ({ quantity }: Movement): boolean => quantity === 0;
