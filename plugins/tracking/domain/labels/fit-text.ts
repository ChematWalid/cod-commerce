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
const ELLIPSIS = '…';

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

/** The largest size at which `text` fits its box; at the smallest one, what does not fit is cut and marked `…`. */
export function fitText(text: string, box: TextBox, measure: Measure): FittedText {
  const roomAt = (size: number): number => Math.max(1, Math.floor(box.height / (size * LINE_HEIGHT)));
  for (let { size } = box; size > box.minSize; size -= SIZE_STEP) {
    const lines = linesAt(text, size, box.width, measure);
    if (lines.length <= roomAt(size)) return { size, lines };
  }
  const size = box.minSize;
  const lines = linesAt(text, size, box.width, measure);
  const room = roomAt(size);
  if (lines.length <= room) return { size, lines };
  const kept = lines.slice(0, room);
  return { size, lines: kept.map((line, index) => (index === room - 1 ? shortened(line, size, box, measure) : line)) };
}

function shortened(line: FittedLine, size: number, { width }: TextBox, measure: Measure): FittedLine {
  let { text } = line;
  while (text !== '' && measure({ ...line, text: text + ELLIPSIS }, size) > width) text = text.slice(0, -1);
  return { ...line, text: text + ELLIPSIS };
}
