import { type Direction, directionOf } from './visual-runs';

/** Where a text goes; sizes in points. */
export interface TextBox {
  readonly width: number;
  readonly height: number;
  readonly size: number;
  /** The smallest size a long text may shrink to before it is cut. */
  readonly minSize: number;
}

export interface FittedLine {
  readonly text: string;
  readonly direction: Direction;
}

export interface FittedText {
  readonly size: number;
  readonly lines: readonly FittedLine[];
}

type Measure = (line: FittedLine, size: number) => number;

/** Room for the marks above and below Arabic letters. */
export const LINE_HEIGHT = 1.35;
const SIZE_STEP = 0.5;
/** Ends a cut text; a bare `…` reads as punctuation. */
const CUT_MARK = '[…]';

/** `text` on lines no wider than `fits` allows, split at spaces, or inside a word longer than a line. */
function wrap(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter((part) => part !== '')) {
    const longer = line === '' ? word : `${line} ${word}`;
    if (fits(longer)) {
      line = longer;
      continue;
    }
    if (line !== '') lines.push(line);
    line = '';
    for (const character of word) {
      if (line !== '' && !fits(line + character)) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  return line === '' ? lines : [...lines, line];
}

function linesAt(text: string, size: number, width: number, measure: Measure): FittedLine[] {
  return text.split('\n').flatMap((paragraph) => {
    const direction = directionOf(paragraph);
    const fits = (line: string): boolean => measure({ text: line, direction }, size) <= width;
    return wrap(paragraph, fits).map((line) => ({ text: line, direction }));
  });
}

/**
 * The largest size at which `text` fits its box. At the smallest one what does not fit is cut and marked `[…]`; given
 * `more`, whole paragraphs are dropped instead and the last line says how many.
 */
export function fitText(text: string, box: TextBox, measure: Measure, more?: (hidden: number) => string): FittedText {
  const roomAt = (size: number): number => Math.max(1, Math.floor(box.height / (size * LINE_HEIGHT)));
  for (let { size } = box; size > box.minSize; size -= SIZE_STEP) {
    const lines = linesAt(text, size, box.width, measure);
    if (lines.length <= roomAt(size)) return { size, lines };
  }
  const size = box.minSize;
  const lines = linesAt(text, size, box.width, measure);
  const room = roomAt(size);
  if (lines.length <= room) return { size, lines };
  const cut = (all: FittedLine[], kept: number): FittedLine[] =>
    all.slice(0, kept).map((line, index) => (index === kept - 1 ? shortened(line, size, box, measure) : line));
  const paragraphs = text.split('\n');
  if (more === undefined || paragraphs.length === 1) return { size, lines: cut(lines, room) };
  const listing = (count: number) => linesAt(paragraphs.slice(0, count).join('\n'), size, box.width, measure);
  const counted = (hidden: number) => linesAt(more(hidden), size, box.width, measure);
  for (let count = paragraphs.length - 1; count > 0; count -= 1) {
    const shown = [...listing(count), ...counted(paragraphs.length - count)];
    if (shown.length <= room) return { size, lines: shown };
  }
  const last = counted(paragraphs.length - 1);
  return { size, lines: [...cut(listing(1), Math.max(1, room - last.length)), ...last] };
}

function shortened(line: FittedLine, size: number, { width }: TextBox, measure: Measure): FittedLine {
  let { text } = line;
  while (text !== '' && measure({ ...line, text: text + CUT_MARK }, size) > width) text = text.slice(0, -1);
  return { ...line, text: text + CUT_MARK };
}
