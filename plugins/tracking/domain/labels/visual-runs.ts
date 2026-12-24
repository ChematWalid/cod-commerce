import bidiFactory from 'bidi-js';

/** The two files of the label font: the Arabic one has no ASCII, the Latin one no Arabic. */
export type LabelFont = 'arabic' | 'latin';
export type Direction = 'ltr' | 'rtl';
/** Whether a font file has a glyph for the character. */
export type FontCoverage = (font: LabelFont, character: string) => boolean;

/** A stretch of one font and direction. */
export interface VisualRun {
  /** What the font engine is given: it lays Latin out as written, and shapes then reverses all of the Arabic file. */
  readonly text: string;
  readonly level: number;
  readonly font: LabelFont;
}

const MISSING = '?';
/** Marks nobody sees (direction marks, byte order mark), which no font draws; the non-joiner shapes Arabic and stays. */
const INVISIBLE = /(?!\u200c)\p{Cf}/gu;

const bidi = bidiFactory();

/** An odd embedding level reads right to left. */
const isRtl = (level: number): boolean => level % 2 === 1; // eslint-disable-line @typescript-eslint/no-magic-numbers -- parity

const fontOf = (character: string, covers: FontCoverage): LabelFont | undefined =>
  (['latin', 'arabic'] as const).find((font) => covers(font, character));

/** The direction a text reads in, by its first letter with one. */
export const directionOf = (text: string): Direction =>
  isRtl(bidi.getEmbeddingLevels(text).paragraphs[0]?.level ?? 0) ? 'rtl' : 'ltr';

/** Turned by hand, where the font engine sets the run in the other direction than it reads. */
const reversed = (text: string): string =>
  Array.from(text)
    .reverse()
    .map((character) => bidi.getMirroredCharacter(character) ?? character)
    .join('');

/**
 * One line of text as runs in the order they are seen from the left (Unicode bidi algorithm). A character neither font
 * has reads `?`.
 */
export function visualRuns(line: string, direction: Direction, covers: FontCoverage): VisualRun[] {
  const characters = Array.from(line.replace(INVISIBLE, '').replace(/\s/g, ' ').normalize('NFC'), (character) =>
    character.length === 1 && fontOf(character, covers) !== undefined ? character : MISSING,
  );
  const text = characters.join('');
  if (text === '') return [];
  const embedding = bidi.getEmbeddingLevels(text, direction);
  const runs: { font: LabelFont; level: number; indices: number[] }[] = [];
  for (const index of bidi.getReorderedIndices(text, embedding)) {
    const font = fontOf(characters[index] ?? MISSING, covers) ?? 'latin';
    const level = embedding.levels[index] ?? 0;
    const last = runs.at(-1);
    if (last?.font === font && last.level === level) last.indices.push(index);
    else runs.push({ font, level, indices: [index] });
  }
  return runs.map(({ font, level, indices }) => {
    const logical = text.slice(Math.min(...indices), Math.max(...indices) + 1);
    // Brackets read right to left but are Latin glyphs; Arabic digits read left to right but are Arabic ones.
    const isTurned = (font === 'latin') === isRtl(level);
    return { font, level, text: isTurned ? reversed(logical) : logical };
  });
}
