import { MONEY_MAX_DZD, STOCK_QUANTITY_MAX, type StockRowProblem, type StockSheetColumn } from '@cod/shared';
import { SheetLowLevelForbiddenError, SheetPriceForbiddenError } from './errors';
import type { SheetFigure, SheetRow } from './sheet-rows';

export interface StockNow {
  readonly isCounted: boolean;
  readonly onHand: number;
  readonly atDefault: number;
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
  readonly namesLocations?: boolean;
}

export type SheetVerdict =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'changed'; readonly change: SheetChange }
  | { readonly kind: 'refused'; readonly problem: StockRowProblem; readonly column?: StockSheetColumn };

type Figures = Pick<SheetRow, 'quantity' | 'lowQuantity' | 'price'>;

const COLUMN_OF_FIGURE = [
  ['quantity', 'quantity'],
  ['lowQuantity', 'low_quantity'],
  ['price', 'price'],
] as const satisfies readonly (readonly [keyof Figures, StockSheetColumn])[];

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

const canDefaultGive = ({ quantity }: SheetChange, { isCounted, onHand, atDefault }: StockNow): boolean =>
  !isCounted || quantity === undefined || quantity >= onHand || atDefault + quantity - onHand >= 0;

export function verdictOf(row: Figures, now: StockNow): SheetVerdict {
  const unreadable = COLUMN_OF_FIGURE.find(([figure]) => row[figure] === 'invalid');
  if (unreadable !== undefined) return { kind: 'refused', problem: 'not-a-whole-number', column: unreadable[1] };
  const change = changeOf(row, now);
  if (typeof row.quantity !== 'number' || !isWithin(change.quantity, STOCK_QUANTITY_MAX)) return refused('quantity');
  if (!isWithin(change.lowQuantity, STOCK_QUANTITY_MAX)) return refused('low-quantity');
  if (!isWithin(change.price, MONEY_MAX_DZD)) return refused('price');
  if (!canDefaultGive(change, now)) return refused('held-elsewhere');
  const isChanged = Object.values(change).some((figure) => figure !== undefined);
  return isChanged ? { kind: 'changed', change } : { kind: 'unchanged' };
}

export function assertMayMake({ price, lowQuantity }: SheetChange, rights: SheetRights): void {
  if (price !== undefined && !(rights.seesPrices && rights.editsPrices)) throw new SheetPriceForbiddenError();
  if (lowQuantity !== undefined && !rights.editsLowLevels) throw new SheetLowLevelForbiddenError();
}
