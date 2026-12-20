import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { realZipOf, sheetXml, workbookFilesOf } from '../support/real-zip';

// unzipper is exceljs's dependency, not ours: resolve it from exceljs, as exceljs does.
const fromExcelJs = createRequire(createRequire(import.meta.url).resolve('exceljs'));
const unzipper = fromExcelJs('unzipper') as { Parse: (options?: { forceStream?: boolean }) => NodeJS.ReadWriteStream };

const SHEET = sheetXml([['name', 'price']]);

/** The entry paths a streaming `unzipper.Parse` (what exceljs uses) reads from the bytes, in order. */
async function streamedPaths(bytes: Uint8Array): Promise<string[]> {
  const paths: string[] = [];
  const parse = Readable.from([Buffer.from(bytes)]).pipe(unzipper.Parse({ forceStream: true }));
  for await (const entry of parse as unknown as AsyncIterable<{ path: string; autodrain: () => void }>) {
    paths.push(entry.path);
    entry.autodrain();
  }
  return paths;
}

describe('the streaming unzipper the xlsx guard is written against (D2266)', () => {
  it('reads an honest workbook as its files, in order', async () => {
    // Arrange
    const files = workbookFilesOf(SHEET);

    // Act and Assert
    expect(await streamedPaths(realZipOf(files))).toEqual(files.map((file) => file.name));
  });

  it('still reads a local record the central directory omits (why the guard compares both views)', async () => {
    // Arrange
    const smuggled = { name: 'xl/sharedStrings.xml', text: 'a'.repeat(1_000), listedAs: null };

    // Act and Assert
    expect(await streamedPaths(realZipOf([smuggled, ...workbookFilesOf(SHEET)]))).toContain('xl/sharedStrings.xml');
  });
});
