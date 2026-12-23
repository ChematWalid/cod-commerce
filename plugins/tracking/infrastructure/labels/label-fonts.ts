import { readFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import type { PDFDocument, PDFFont } from 'pdf-lib';
import type { FittedLine } from '../../domain/labels/fit-text';
import { type LabelFont, type VisualRun, visualRuns } from '../../domain/labels/visual-runs';

type Weight = 400 | 600;

/** One weight of the label font: both its files, as one. */
export interface FontPair {
  /** The line's runs, from the left, each with the font that draws it. */
  runsOf(
    line: FittedLine,
    size: number,
  ): readonly (Pick<VisualRun, 'text'> & { readonly font: PDFFont; readonly width: number })[];
  widthOf(line: FittedLine, size: number): number;
}

/** The OFL-1.1 font the storefront and the dashboard already ship. */
const fileOf = (script: LabelFont, weight: Weight): string =>
  require.resolve(
    `@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${script}-${String(weight)}-normal.woff`,
  );

async function pairOf(pdf: PDFDocument, weight: Weight): Promise<FontPair> {
  const embedded = async (script: LabelFont): Promise<PDFFont> =>
    pdf.embedFont(await readFile(fileOf(script, weight)), { subset: true });
  const fonts = { arabic: await embedded('arabic'), latin: await embedded('latin') };
  const glyphs = { arabic: new Set(fonts.arabic.getCharacterSet()), latin: new Set(fonts.latin.getCharacterSet()) };
  const covers = (font: LabelFont, character: string): boolean => glyphs[font].has(character.codePointAt(0) ?? 0);
  // Shaping is what costs, and an Arabic word is a run: the same words come again on every size, line and page.
  const runWidths = { arabic: new Map<string, number>(), latin: new Map<string, number>() };
  const unitWidthOf = (font: LabelFont, text: string): number => {
    const width = runWidths[font].get(text) ?? fonts[font].widthOfTextAtSize(text, 1);
    runWidths[font].set(text, width);
    return width;
  };
  const runsOf: FontPair['runsOf'] = ({ text, direction }, size) =>
    visualRuns(text, direction, covers).map((run) => ({
      text: run.text,
      font: fonts[run.font],
      width: unitWidthOf(run.font, run.text) * size,
    }));
  const lineWidths = new Map<string, number>();
  const widthOf: FontPair['widthOf'] = (line, size) => {
    const key = `${line.direction}:${line.text}`;
    const known = lineWidths.get(key) ?? runsOf(line, 1).reduce((sum, { width }) => sum + width, 0);
    lineWidths.set(key, known);
    return known * size;
  };
  return { runsOf, widthOf };
}

/** The fonts of one document, embedded as the subset it uses. */
export async function labelFontsOf(pdf: PDFDocument): Promise<{ regular: FontPair; bold: FontPair }> {
  pdf.registerFontkit(fontkit);
  return { regular: await pairOf(pdf, 400), bold: await pairOf(pdf, 600) };
}
