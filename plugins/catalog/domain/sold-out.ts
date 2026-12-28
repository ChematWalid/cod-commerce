export interface ProductSaleState {
  readonly countedFromStock: boolean;
  readonly soldOut: boolean;
  readonly emptyVariantIds: ReadonlySet<string>;
}

export interface SoldOutState {
  readonly soldOut: boolean;
  readonly allowOutOfStockOrders: boolean;
}

export const isOrderable = ({ soldOut, allowOutOfStockOrders }: SoldOutState): boolean =>
  !soldOut || allowOutOfStockOrders;

export function isVariantSoldOut(product: ProductSaleState, variantId: string): boolean {
  const isSwitchedOff = product.soldOut && !product.countedFromStock;
  return isSwitchedOff || product.emptyVariantIds.has(variantId);
}

export type SoldOutOrdersAction = 'stop' | 'resume';

export const allowsOrdersAfter = (action: SoldOutOrdersAction): boolean => action === 'resume';
