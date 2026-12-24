import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import type { ReadLimits } from '../../application/ports/spreadsheet-format.port';
import { FileTypeError } from '../../domain/errors';
import { XlsxSpreadsheetReader } from '../../infrastructure/xlsx-reader';
import { realZipOf, workbookFilesOf, xlsxOf } from '../support/real-zip';

const SLOW_DISK_MS = 100;
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const limits: ReadLimits = { maxRows: 5_000, deadlineAt: Number.POSITIVE_INFINITY, now: Date.now };
const read = (bytes: Uint8Array) => new XlsxSpreadsheetReader().read(bytes, limits);

/** Opening any file takes long enough for a small zip to be read to its end meanwhile. */
function slowDisk(): void {
  const open = fs.open.bind(fs);
  vi.spyOn(fs, 'open').mockImplementation(((...args: Parameters<typeof fs.open>) => {
    setTimeout(() => {
      open(...args);
    }, SLOW_DISK_MS);
  }) as typeof fs.open);
}

/** A one-column workbook of shared strings with its parts as Excel orders them: the strings after the sheet. */
function excelOrdered(texts: readonly string[]): Uint8Array {
  const rows = texts.map((_, index) => {
    const row = String(index + 1);
    return `<row r="${row}"><c r="A${row}" t="s"><v>${String(index)}</v></c></row>`;
  });
  const items = texts.map((text) => `<si><t>${text}</t></si>`);
  return realZipOf([
    ...workbookFilesOf(`<worksheet xmlns="${NS}"><sheetData>${rows.join('')}</sheetData></worksheet>`),
    { name: 'xl/sharedStrings.xml', text: `<sst xmlns="${NS}">${items.join('')}</sst>` },
  ]);
}

/** Arabic letters in an order that deflates poorly, so the part stays under the zip ratio cap. */
function arabicNoise(start: number, length: number): string {
  let seed = start + 7;
  return Array.from({ length }, () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return String.fromCharCode(0x0627 + (Math.floor(seed / 65_536) % 20));
  }).join('');
}

describe('XlsxSpreadsheetReader reads every part whatever the timing (issue 644)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a workbook part written last is not lost on a slow disk', async () => {
    // Arrange: exceljs writes xl/workbook.xml last
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('products').addRow(['name', 1500]);
    const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
    slowDisk();

    // Act and Assert
    await expect(read(bytes)).resolves.toMatchObject({ rows: [{ number: 1, cells: ['name', '1500'] }] });
  });

  it('shared strings after the sheet are not lost on a slow disk', async () => {
    // Arrange
    const bytes = excelOrdered(['name', 'Shirt']);
    slowDisk();

    // Act
    const sheet = await read(bytes);

    // Assert
    expect(sheet.rows.map((row) => row.cells)).toEqual([['name'], ['Shirt']]);
  });

  it('a letter of several bytes is never split between two pieces of a part', async () => {
    // Arrange: 2-byte letters behind odd and even offsets, far past one piece
    const texts = Array.from({ length: 60 }, (_, index) => `${'a'.repeat(index % 2)}${arabicNoise(index, 2_000)}`);

    // Act
    const sheet = await read(excelOrdered(texts));

    // Assert
    expect(sheet.rows.map((row) => row.cells[0])).toEqual(texts);
  });

  it('a refusal for broken XML keeps what the parser threw as its cause', async () => {
    // Act
    const refusal: unknown = await read(xlsxOf('<worksheet><sheetData></worksheet>')).catch((error: unknown) => error);

    // Assert
    expect(refusal).toBeInstanceOf(FileTypeError);
    expect((refusal as FileTypeError).cause).toBeInstanceOf(Error);
  });
});
