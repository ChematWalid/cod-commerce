import type { LineProblemReason } from '@cod/shared';

export interface ProductSaleState {
  readonly countedFromStock: boolean;
  readonly soldOut: boolean;
  readonly unitsLeft: ReadonlyMap<string, number>;
}

export interface SoldOutState {
  readonly soldOut: boolean;
  readonly allowOutOfStockOrders: boolean;
}

export const isOrderable = ({ soldOut, allowOutOfStockOrders }: SoldOutState): boolean =>
  !soldOut || allowOutOfStockOrders;

export function isVariantSoldOut(product: ProductSaleState, variantId: string): boolean {
  const isSwitchedOff = product.soldOut && !product.countedFromStock;
  const left = product.unitsLeft.get(variantId);
  return isSwitchedOff || (left !== undefined && left <= 0);
}

export type StockProblem = Extract<LineProblemReason, 'sold-out' | 'too-few-left'>;

export function stockProblemOf(product: ProductSaleState, variantId: string, quantity: number): StockProblem | null {
  if (isVariantSoldOut(product, variantId)) return 'sold-out';
  const left = product.unitsLeft.get(variantId);
  return left !== undefined && left < quantity ? 'too-few-left' : null;
}

export type SoldOutOrdersAction = 'stop' | 'resume';

export const allowsOrdersAfter = (action: SoldOutOrdersAction): boolean => action === 'resume';
