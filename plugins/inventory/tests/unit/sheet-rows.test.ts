import { INVENTORY_ERROR_CODES as C, STOCK_SHEET_MAX_ROWS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { sheetRowsOf } from '../../domain/sheet-rows';
import { linesOf } from '../fakes/sheet-world';

const HEADER = 'variant_id,sku,name,quantity,low_quantity,price';
const codeOf = (read: () => unknown): unknown => {
  try {
    read();
  } catch (error: unknown) {
    return (error as { code: string }).code;
  }
  return 'read';
};

describe('the rows of a stock sheet', () => {
  it('are found under a title, by the names of their columns in any order', () => {
    const rows = sheetRowsOf(linesOf('Stock of December', 'Quantity, SKU ', '5,S-1'), true);

    expect(rows).toEqual([
      { row: 3, variantId: '', sku: 'S-1', name: '', quantity: 5, lowQuantity: 'absent', price: 'absent' },
    ]);
  });

  it.each([
    ['5.0', 5],
    ['5.00', 5],
    ['1000', 1_000],
    ['1.000', 'invalid'],
    ['2.000', 'invalid'],
    ['2.500', 'invalid'],
    ['1 000', 'invalid'],
    ['1\u00a0000', 'invalid'],
    ['٥', 'invalid'],
    ['#REF!', 'invalid'],
    ['-3', -3],
    ['', 'blank'],
    ['=1+1', 'invalid'],
    ["'=1+1", 'invalid'],
    ['1.5', 'invalid'],
    ['1e3', 'invalid'],
    ['0x10', 'invalid'],
    ['99999999999', 'invalid'],
    ['five', 'invalid'],
  ])('read the quantity %j as %j', (text, quantity) => {
    expect(sheetRowsOf(linesOf(HEADER, `41,,,${text},,`), true)[0]?.quantity).toBe(quantity);
  });

  it('read 1,000 in one cell as no number, never as 1', () => {
    const lines = [HEADER.split(','), ['41', '', '', '1,000', '', '']].map((cells, number) => ({ number, cells }));

    expect(sheetRowsOf({ lines, isCut: false }, true)[0]?.quantity).toBe('invalid');
  });

  it('read a SKU our own export guarded as the SKU it was', () => {
    expect(sheetRowsOf(linesOf(HEADER, ",'=S-1,,1,,"), true)[0]?.sku).toBe('=S-1');
  });

  it.each([
    ['no quantity', 'variant_id,name'],
    ['nothing that names a product', 'name,quantity'],
    ['a column named twice', 'sku,quantity,quantity'],
    ['nothing', ''],
  ])('are refused under a header with %s', (_case, header) => {
    expect(codeOf(() => sheetRowsOf(linesOf(header, '1,2'), true))).toBe(C.SHEET_HEADER_MISSING);
  });

  it('are refused with a price column by a member who may not see prices', () => {
    expect(codeOf(() => sheetRowsOf(linesOf(HEADER, '41,,,1,,'), false))).toBe(C.SHEET_PRICE_FORBIDDEN);
  });

  it('are at most a thousand', () => {
    const rowsOf = (count: number) => linesOf(HEADER, ...Array.from({ length: count }, () => '41,,,1,,'));

    expect(sheetRowsOf(rowsOf(STOCK_SHEET_MAX_ROWS), true)).toHaveLength(STOCK_SHEET_MAX_ROWS);
    expect(codeOf(() => sheetRowsOf(rowsOf(STOCK_SHEET_MAX_ROWS + 1), true))).toBe(C.SHEET_TOO_LONG);
    expect(codeOf(() => sheetRowsOf({ ...rowsOf(1), isCut: true }, true))).toBe(C.SHEET_TOO_LONG);
  });
});
