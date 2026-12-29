import type { CodOrderStatus } from './rows';
import { unitsMissingToLeave } from './stock-shortage';

export const STATES_WITH_GOODS_TO_SEND = [
  'Pending',
  'Scheduled',
  'Confirmed',
] as const satisfies readonly CodOrderStatus[];

export interface OrderedVariantFigures {
  readonly codOrderId: string;
  readonly variantId: string;
  readonly needed: number;
  readonly unheld: number;
  readonly onShelf: number;
  readonly free: number;
  readonly isShort: boolean;
}

/** One counted product an open order still has to send. */
export interface OrderLineStock {
  readonly codOrderId: string;
  readonly variantId: string;
  readonly available: number;
  readonly isShort: boolean;
  readonly canLeave: boolean;
  readonly sellsWhenOut: boolean;
}

export function lineStockOf(figures: OrderedVariantFigures, outOfStockThreshold: number): OrderLineStock {
  const { codOrderId, variantId, needed, unheld, onShelf, free, isShort } = figures;
  const sellsWhenOut = outOfStockThreshold < 0;
  const missing = unitsMissingToLeave({ needed, unheld, onShelf, sellable: free - outOfStockThreshold });
  return {
    codOrderId,
    variantId,
    available: Math.max(0, free + needed - unheld),
    isShort,
    canLeave: missing === 0 || sellsWhenOut,
    sellsWhenOut,
  };
}
