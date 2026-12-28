import type ExcelJS from 'exceljs';
import type { ReadLimits, SheetRows, SpreadsheetReader } from '../application/ports/spreadsheet-format.port';
import { FileTypeError } from '../domain/errors';
import { inspectZip } from '../domain/zip-inspect';
import { localHeadersMatch } from '../domain/zip-local-headers';
import { SheetCollector } from './sheet-limits';
import { firstSheetRows } from './workbook-parts';
import { assertSafeParts } from './xml-guard';

/** What exceljs puts in a cell: a scalar, or an object for formulas, rich text, links and errors. */
type CellValue = ExcelJS.CellValue;

/** The text of a cell as Excel showed it: the cached result of a formula, never the formula (D2222). */
function textOf(value: CellValue, unreadFormula: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  return textOfObject(value, unreadFormula);
}

function textOfObject(value: object, unreadFormula: string): string {
  if ('result' in value) return textOf(value.result as CellValue, unreadFormula);
  if ('richText' in value && Array.isArray(value.richText)) {
    return value.richText.map((run: { text?: unknown }) => (typeof run.text === 'string' ? run.text : '')).join('');
  }
  if ('text' in value) return textOf(value.text as CellValue, unreadFormula);
  if ('error' in value && typeof value.error === 'string') return value.error;
  return unreadFormula;
}

/** A row's cells as text: exceljs's `values` are 1-based and sparse. */
function cellsOf(row: ExcelJS.Row, unreadFormula: string): string[] {
  const values = row.values as CellValue[];
  return Array.from({ length: Math.max(0, values.length - 1) }, (_, index) => textOf(values[index + 1], unreadFormula));
}

/** Whether exceljs failed on the bytes (a broken zip or XML), as opposed to one of our own refusals. */
const isParseFailure = (error: unknown): error is Error => error instanceof Error && !(error instanceof FileTypeError);

/**
 * The xlsx reader of the format registry (D2209, D2222, D2266): the zip's central directory checked first
 * (`inspectZip`: entries, sizes, ratio, workbook parts), then its local records matched to it one to one
 * (`localHeadersMatch`: no local record the directory hides), every part inflated within its claimed size and XML parts
 * with a DTD or entity refused (`assertSafeParts`), then exceljs parses the first worksheet's cached values
 * ({@link firstSheetRows}), with the row, column, cell and deadline limits of {@link SheetCollector}.
 */
export class XlsxSpreadsheetReader implements SpreadsheetReader {
  async read(bytes: Uint8Array, limits: ReadLimits): Promise<SheetRows> {
    const verdict = inspectZip(bytes);
    if (!verdict.ok || !localHeadersMatch(bytes, verdict.entries, verdict.directoryOffset)) {
      throw new FileTypeError();
    }
    assertSafeParts(bytes, verdict.entries);
    const collector = new SheetCollector(limits);
    try {
      for await (const row of firstSheetRows(bytes, verdict.entries)) {
        if (!collector.add({ number: row.number, cells: cellsOf(row, limits.unreadFormulaText ?? '') })) break;
      }
    } catch (error: unknown) {
      if (isParseFailure(error)) throw new FileTypeError(error);
      throw error;
    }
    return collector.result();
  }
}
