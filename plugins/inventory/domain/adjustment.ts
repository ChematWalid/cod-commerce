import type { AdjustStockBody } from '@cod/shared';
import { AlreadyPaidNotReceivedError, NotEnoughOnShelfError } from './errors';
import type { Movement } from './movement-types';

export function movementsOfAdjustment({ delta, reason }: AdjustStockBody): readonly Movement[] {
  if (delta === 0) return [];
  const quantity = Math.abs(delta);
  const isAdded = delta > 0;
  const shelf: Movement = { reason, bucket: 'shelf', direction: isAdded ? 'in' : 'out', quantity };
  if (reason !== 'damaged') return [shelf];
  return [shelf, { reason, bucket: 'damaged', direction: isAdded ? 'out' : 'in', quantity }];
}

export function assertReceivedIfPaid({ reason, isAlreadyPaid }: AdjustStockBody): void {
  if (isAlreadyPaid && reason !== 'received') throw new AlreadyPaidNotReceivedError();
}

export function assertShelfHolds(unitsThere: number, delta: number): void {
  if (delta < 0 && unitsThere + delta < 0) throw new NotEnoughOnShelfError();
}
