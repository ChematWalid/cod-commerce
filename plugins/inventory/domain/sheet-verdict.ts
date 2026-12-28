import { MONEY_MAX_DZD, STOCK_QUANTITY_MAX, type StockRowProblem } from '@cod/shared';
import { SheetLowLevelForbiddenError, SheetPriceForbiddenError } from './errors';
import type { SheetFigure, SheetRow } from './sheet-rows';

export interface StockNow {
  readonly isCounted: boolean;
  readonly onHand: number;
  readonly shelfCounts: number;
  readonly lowQuantity: number | null;
  readonly unitCost: number | null;
}

export interface SheetChange {
  readonly quantity?: number;
  readonly lowQuantity?: number;
  readonly price?: number;
}

export interface SheetRights {
  readonly seesPrices: boolean;
  readonly editsPrices: boolean;
  readonly editsLowLevels: boolean;
}

export type SheetVerdict =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'changed'; readonly change: SheetChange }
  | { readonly kind: 'refused'; readonly problem: StockRowProblem };

type Figures = Pick<SheetRow, 'quantity' | 'lowQuantity' | 'price'>;

const refused = (problem: StockRowProblem): SheetVerdict => ({ kind: 'refused', problem });

const isWithin = (value: number | undefined, max: number): boolean =>
  value === undefined || (value >= 0 && value <= max);

const newFigure = (cell: SheetFigure, now: number | null): number | undefined =>
  typeof cell === 'number' && cell !== now ? cell : undefined;

const changeOf = ({ quantity, lowQuantity, price }: Figures, now: StockNow): SheetChange => ({
  quantity: newFigure(quantity, now.isCounted ? now.onHand : null),
  lowQuantity: newFigure(lowQuantity, now.lowQuantity),
  price: newFigure(price, now.unitCost),
});

export function verdictOf(row: Figures, now: StockNow): SheetVerdict {
  const change = changeOf(row, now);
  if (typeof row.quantity !== 'number' || !isWithin(change.quantity, STOCK_QUANTITY_MAX)) return refused('quantity');
  if (row.lowQuantity === 'invalid' || !isWithin(change.lowQuantity, STOCK_QUANTITY_MAX))
    return refused('low-quantity');
  if (row.price === 'invalid' || !isWithin(change.price, MONEY_MAX_DZD)) return refused('price');
  const isChanged = Object.values(change).some((figure) => figure !== undefined);
  return isChanged ? { kind: 'changed', change } : { kind: 'unchanged' };
}

export function assertMayMake({ price, lowQuantity }: SheetChange, rights: SheetRights): void {
  if (price !== undefined && !(rights.seesPrices && rights.editsPrices)) throw new SheetPriceForbiddenError();
  if (lowQuantity !== undefined && !rights.editsLowLevels) throw new SheetLowLevelForbiddenError();
}
