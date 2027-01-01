import {
  INVENTORY_ERROR_CODES,
  STOCK_ITEM_NAME_MAX,
  type StockRowProblem,
  type StockSheetProblem,
  type StockSheetRow,
} from '@cod/shared';
import type { ShipmentOpenError } from '../../domain/errors';
import type { StockVariant } from '../../domain/ports/stock-desk.port';
import type { SheetRow } from '../../domain/sheet-rows';
import type { SheetVerdict } from '../../domain/sheet-verdict';

export interface NamedRow {
  readonly row: SheetRow;
  readonly variant: StockVariant;
}

export interface RefusedRow {
  readonly kind: 'refused';
  readonly problem: StockSheetProblem;
}

export type SheetOutcome = { readonly kind: 'applied' } | { readonly kind: 'unchanged' } | RefusedRow;

export const namedRowOf = (row: SheetRow, variant: StockVariant | undefined): StockSheetRow => ({
  row: row.row,
  variantId: variant?.variantId ?? null,
  sku: (variant?.sku ?? row.sku).slice(0, STOCK_ITEM_NAME_MAX),
  name: (variant?.name ?? row.name).slice(0, STOCK_ITEM_NAME_MAX),
});

export const refusedRow = (
  row: SheetRow,
  variant: StockVariant | undefined,
  problem: StockRowProblem,
  more: Pick<StockSheetProblem, 'column' | 'products'> = {},
): RefusedRow => ({
  kind: 'refused',
  problem: { ...namedRowOf(row, variant), problem, ...more },
});

export const refusedByVerdict = (
  { row, variant }: NamedRow,
  { problem, column }: SheetVerdict & { readonly kind: 'refused' },
): StockSheetProblem => refusedRow(row, variant, problem, column === undefined ? {} : { column }).problem;

const SHIPMENT_PROBLEMS: Readonly<Record<string, StockRowProblem>> = {
  [INVENTORY_ERROR_CODES.ORDER_BEING_SENT]: 'order-being-sent',
  [INVENTORY_ERROR_CODES.ORDER_WAITING]: 'order-waiting',
  [INVENTORY_ERROR_CODES.ORDER_IN_DOUBT]: 'order-in-doubt',
};

export function heldUp({ row, variant }: NamedRow, { code, shipment }: ShipmentOpenError): RefusedRow {
  const problem = SHIPMENT_PROBLEMS[code] ?? 'shipment-unfinished';
  const { orderNumber } = shipment;
  return { kind: 'refused', problem: { ...namedRowOf(row, variant), problem, orderNumber } };
}
