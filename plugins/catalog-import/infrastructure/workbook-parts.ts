import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import type { ZipEntry } from '../domain/zip-inspect';
import { partBytesOf } from './xml-guard';

const SHARED_STRINGS_PART = 'xl/sharedStrings.xml';
const WORKSHEET_PART = /^xl\/worksheets\/sheet(\d+)\.xml$/;
/** Characters handed to the XML parser at a time, so the row limits and the deadline are checked between pieces. */
const PIECE_CHARS = 65_536;

/** The two part parsers of exceljs 4.4.0's `WorkbookReader` used here; its types leave them out. */
interface PartParsers {
  _parseSharedStrings(part: Readable): AsyncGenerator<unknown>;
  _parseWorksheet(part: Readable, sheetNo: string): Iterable<{ readonly value: AsyncIterable<ExcelJS.Row> }>;
}

/** The part's text in pieces: decoded whole, because exceljs decodes each piece alone and would split a letter. */
function* piecesOf(text: string): Generator<string> {
  for (let at = 0; at < text.length; at += PIECE_CHARS) yield text.slice(at, at + PIECE_CHARS);
}

/**
 * The rows of a workbook's first worksheet, with its shared strings resolved; none when it has no worksheet part.
 *
 * The parts are read from the checked zip directory, shared strings first, and not by `WorkbookReader`'s own zip loop:
 * that loop stops at unzipper's `end` event, which comes while entries are still waiting to be read, so parts behind a
 * slow step (its temp file for the sheet) were dropped and a valid file was refused or lost its texts (issue 644).
 */
export async function* firstSheetRows(bytes: Uint8Array, entries: readonly ZipEntry[]): AsyncGenerator<ExcelJS.Row> {
  const sheet = entries.find((entry) => WORKSHEET_PART.test(entry.name));
  if (sheet === undefined) return;
  const partOf = (entry: ZipEntry): Readable => Readable.from(piecesOf(partBytesOf(bytes, entry).toString('utf8')));
  const parsers = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([]), {
    worksheets: 'emit',
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
    entries: 'ignore',
  }) as unknown as PartParsers;
  const strings = entries.find((entry) => entry.name === SHARED_STRINGS_PART);
  if (strings !== undefined) {
    // 'cache' yields nothing, so one step runs to the end and fills the reader's shared strings.
    await parsers._parseSharedStrings(partOf(strings)).next();
  }
  const sheetNo = WORKSHEET_PART.exec(sheet.name)?.[1] ?? '';
  for (const { value: rows } of parsers._parseWorksheet(partOf(sheet), sheetNo)) yield* rows;
}
