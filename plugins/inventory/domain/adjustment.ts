import { type AdjustStockBody, COUNT_STOCK_REASONS, type StockReason } from '@cod/shared';
import { AlreadyPaidNotReceivedError, NotEnoughOnShelfError } from './errors';
import { changeBy, type Movement } from './movement-types';
import { OptionRemovedError } from './option-errors';

const MAY_RAISE_A_REMOVED_OPTION: ReadonlySet<StockReason> = new Set(['damaged', ...COUNT_STOCK_REASONS]);

export function movementsOfAdjustment({ delta, reason }: AdjustStockBody): readonly Movement[] {
  const shelf: Movement = { reason, bucket: 'shelf', ...changeBy(delta) };
  return reason === 'damaged' ? [shelf, { reason, bucket: 'damaged', ...changeBy(-delta) }] : [shelf];
}

export function assertReceivedIfPaid({ reason, isAlreadyPaid }: AdjustStockBody): void {
  if (isAlreadyPaid && reason !== 'received') throw new AlreadyPaidNotReceivedError();
}

export function assertBringsNoNewUnits({ delta, reason }: AdjustStockBody): void {
  if (delta > 0 && !MAY_RAISE_A_REMOVED_OPTION.has(reason)) throw new OptionRemovedError();
}

export function assertShelfHolds(unitsThere: number, delta: number): void {
  if (delta < 0 && unitsThere + delta < 0) throw new NotEnoughOnShelfError();
}
