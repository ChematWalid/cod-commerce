import type { AdjustStockBody } from '@cod/shared';
import { AlreadyPaidNotReceivedError, NotEnoughOnShelfError } from './errors';
import { changeBy, type Movement } from './movement-types';
import { OptionRemovedError } from './option-errors';

export function movementsOfAdjustment({ delta, reason }: AdjustStockBody): readonly Movement[] {
  const shelf: Movement = { reason, bucket: 'shelf', ...changeBy(delta) };
  return reason === 'damaged' ? [shelf, { reason, bucket: 'damaged', ...changeBy(-delta) }] : [shelf];
}

export function assertReceivedIfPaid({ reason, isAlreadyPaid }: AdjustStockBody): void {
  if (isAlreadyPaid && reason !== 'received') throw new AlreadyPaidNotReceivedError();
}

export function assertTakesUnitsOnly({ delta, reason }: AdjustStockBody): void {
  if (delta > 0 && reason !== 'damaged') throw new OptionRemovedError();
}

export function assertShelfHolds(unitsThere: number, delta: number): void {
  if (delta < 0 && unitsThere + delta < 0) throw new NotEnoughOnShelfError();
}
