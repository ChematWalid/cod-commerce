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

export const areOptionsCounted = (
  { countedFromStock, unitsLeft }: Pick<ProductSaleState, 'countedFromStock' | 'unitsLeft'>,
  variantIds: readonly string[],
): boolean => countedFromStock || (variantIds.length > 0 && variantIds.every((id) => unitsLeft.has(id)));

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

export interface StockChange {
  readonly before: number;
  readonly after: number;
}

const onSale = (units: number): number => Math.max(units, 0);

export const movesUnitsOnSale = ({ before, after }: StockChange): boolean => onSale(before) !== onSale(after);

export const matters = (change: StockChange, unitsNeeded = 1): boolean =>
  movesUnitsOnSale(change) && Math.min(onSale(change.before), onSale(change.after)) < unitsNeeded;

export type SoldOutOrdersAction = 'stop' | 'resume';

export const allowsOrdersAfter = (action: SoldOutOrdersAction): boolean => action === 'resume';
