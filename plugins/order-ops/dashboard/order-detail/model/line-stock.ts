import type { OrderStockLine } from '@cod/shared';

export function stockTextIdOf({ isShort, available }: OrderStockLine): string {
  if (available === undefined) return isShort ? 'order-ops.line-stock-short' : 'order-ops.line-stock-enough';
  return isShort ? 'order-ops.line-stock-short-count' : 'order-ops.line-stock-enough-count';
}
