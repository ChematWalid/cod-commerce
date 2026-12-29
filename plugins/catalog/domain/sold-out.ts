import type { LineProblemReason } from '@cod/shared';

export interface ProductSaleState {
  readonly isPack: boolean;
  readonly countedFromStock: boolean;
  readonly isSwitchedOff: boolean;
  readonly soldOut: boolean;
  readonly unitsLeft: ReadonlyMap<string, number>;
  readonly shortPacks: ReadonlySet<string>;
  readonly stoppedPacks: ReadonlySet<string>;
}

export function isVariantSoldOut(product: ProductSaleState, variantId: string): boolean {
  const left = product.unitsLeft.get(variantId);
  return product.isSwitchedOff || product.shortPacks.has(variantId) || (left !== undefined && left <= 0);
}

export function isVariantOrderable(
  product: ProductSaleState,
  variantId: string,
  allowOutOfStockOrders: boolean | null,
): boolean {
  if (product.isPack) return !product.isSwitchedOff && !product.stoppedPacks.has(variantId);
  return !isVariantSoldOut(product, variantId) || allowOutOfStockOrders !== false;
}

export type StockProblem = Extract<LineProblemReason, 'sold-out' | 'too-few-left'>;

export function stockProblemOf(product: ProductSaleState, variantId: string, quantity: number): StockProblem | null {
  if (product.isPack) return isVariantOrderable(product, variantId, null) ? null : 'sold-out';
  if (isVariantSoldOut(product, variantId)) return 'sold-out';
  const left = product.unitsLeft.get(variantId);
  return left !== undefined && left < quantity ? 'too-few-left' : null;
}

export type SoldOutOrdersAction = 'stop' | 'resume';

export const allowsOrdersAfter = (action: SoldOutOrdersAction): boolean => action === 'resume';
