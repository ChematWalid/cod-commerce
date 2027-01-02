import {
  IMPORT_HEADER_WINDOW_ROWS,
  STOCK_SHEET_COLUMNS,
  STOCK_SHEET_MAX_ROWS,
  type StockSheetColumn,
  unguardCell,
} from '@cod/shared';
import { SheetHeaderMissingError, SheetPriceForbiddenError, SheetTooLongError } from './errors';

export interface SheetLines {
  readonly lines: readonly { readonly number: number; readonly cells: readonly string[] }[];
  readonly isCut: boolean;
}

export type SheetFigure = number | 'absent' | 'blank' | 'invalid';

export interface SheetRow {
  readonly row: number;
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly location?: string;
  readonly quantity: SheetFigure;
  readonly lowQuantity: SheetFigure;
  readonly price: SheetFigure;
}

type Cells = readonly string[];
type ColumnPlaces = ReadonlyMap<StockSheetColumn, number>;

const WHOLE_NUMBER = /^-?\d{1,10}(?:\.0{1,2})?$/u;

const textOf = (cell: string | undefined): string => unguardCell((cell ?? '').trim()).trim();

function figureOf(text: string | undefined): SheetFigure {
  if (text === undefined) return 'absent';
  if (text === '') return 'blank';
  return WHOLE_NUMBER.test(text) ? Number.parseInt(text, 10) : 'invalid';
}

function placesOf(cells: Cells): ColumnPlaces | null {
  const names = cells.map((cell) => textOf(cell).toLowerCase());
  const known = STOCK_SHEET_COLUMNS.filter((column) => names.includes(column));
  const isEachOnce = known.every((column) => names.indexOf(column) === names.lastIndexOf(column));
  const isNamed = known.includes('variant_id') || known.includes('sku');
  if (!isEachOnce || !isNamed || !known.includes('quantity')) return null;
  return new Map(known.map((column) => [column, names.indexOf(column)]));
}

export function sheetRowsOf({ lines, isCut }: SheetLines, seesPrices: boolean): readonly SheetRow[] {
  const header = lines.slice(0, IMPORT_HEADER_WINDOW_ROWS).findIndex(({ cells }) => placesOf(cells) !== null);
  const places = placesOf(lines[header]?.cells ?? []);
  if (places === null) throw new SheetHeaderMissingError();
  if (places.has('price') && !seesPrices) throw new SheetPriceForbiddenError();
  const rows = lines.slice(header + 1);
  if (isCut || rows.length > STOCK_SHEET_MAX_ROWS) throw new SheetTooLongError();
  return rows.map(({ number, cells }) => rowOf(number, cells, places));
}

function rowOf(row: number, cells: Cells, places: ColumnPlaces): SheetRow {
  const text = (column: StockSheetColumn): string | undefined => {
    const place = places.get(column);
    return place === undefined ? undefined : textOf(cells[place]);
  };
  return {
    row,
    variantId: text('variant_id') ?? '',
    sku: text('sku') ?? '',
    name: text('name') ?? '',
    location: text('location'),
    quantity: figureOf(text('quantity')),
    lowQuantity: figureOf(text('low_quantity')),
    price: figureOf(text('price')),
  };
}
