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

/** More than any box holds; what comes after is cut before anything is measured. */
const MAX_CHARACTERS = 1000;
const HALVES = 2;

/** How many of `characters` fit, by halving: measuring a line is what costs. */
function fitting(characters: readonly string[], fits: (line: string) => boolean): number {
  let [most, tooMany] = [0, characters.length + 1];
  while (tooMany - most > 1) {
    const count = Math.floor((most + tooMany) / HALVES);
    if (fits(characters.slice(0, count).join(''))) most = count;
    else tooMany = count;
  }
  return most;
}

/**
 * `text` on lines no wider than `most`, split at spaces, or inside a word longer than a line. A line is as wide as its
 * words and spaces, so each word is measured once and not again with every line it could end.
 */
function* wrap(text: string, most: number, widthOf: (text: string) => number): Generator<string> {
  const space = widthOf(' ');
  let line = '';
  let width = 0;
  for (const word of text.split(/\s+/).filter((part) => part !== '')) {
    const longer = width + space + widthOf(word);
    if (line !== '' && longer <= most) {
      line = `${line} ${word}`;
      width = longer;
      continue;
    }
    if (line !== '') yield line;
    let rest = Array.from(word);
    while (widthOf(rest.join('')) > most && rest.length > 1) {
      const count = Math.max(
        1,
        fitting(rest, (start) => widthOf(start) <= most),
      );
      yield rest.slice(0, count).join('');
      rest = rest.slice(count);
    }
    line = rest.join('');
    width = widthOf(line);
  }
  if (line !== '') yield line;
}

/** The lines of `text`, no further than the first one past `room`. */
function linesOf(text: string, most: number, widthOf: (line: FittedLine) => number, room = Infinity): FittedLine[] {
  const lines: FittedLine[] = [];
  for (const paragraph of text.split('\n')) {
    const direction = directionOf(paragraph);
    for (const line of wrap(paragraph, most, (part) => widthOf({ text: part, direction }))) {
      lines.push({ text: line, direction });
      if (lines.length > room) return lines;
    }
  }
  return lines;
}

const capped = (paragraph: string): string =>
  paragraph.length > MAX_CHARACTERS ? paragraph.slice(0, MAX_CHARACTERS) + CUT_MARK : paragraph;

/**
 * The largest size at which `text` fits its box. At the smallest one what does not fit is cut and marked `[…]`; given
 * `more`, whole paragraphs are dropped instead and the last line says how many.
 */
export function fitText(whole: string, box: TextBox, measure: Measure, more?: (hidden: number) => string): FittedText {
  const paragraphs = whole.split('\n').map(capped);
  const text = paragraphs.join('\n');
  const widthAt =
    (size: number) =>
    (line: FittedLine): number =>
      measure(line, size);
  const roomAt = (size: number): number => Math.max(1, Math.floor(box.height / (size * LINE_HEIGHT)));
  for (let { size } = box; size > box.minSize; size -= SIZE_STEP) {
    const lines = linesOf(text, box.width, widthAt(size), roomAt(size));
    if (lines.length <= roomAt(size)) return { size, lines };
  }
  const size = box.minSize;
  const room = roomAt(size);
  const lines = linesOf(text, box.width, widthAt(size), room);
  if (lines.length <= room) return { size, lines };
  const cut = (all: FittedLine[], kept: number): FittedLine[] =>
    all.slice(0, kept).map((line, index) => (index === kept - 1 ? shortened(line, box.width, widthAt(size)) : line));
  if (more === undefined || paragraphs.length === 1) return { size, lines: cut(lines, room) };
  const listing = (count: number) => linesOf(paragraphs.slice(0, count).join('\n'), box.width, widthAt(size), room);
  const counted = (hidden: number) => linesOf(more(hidden), box.width, widthAt(size));
  for (let count = Math.min(paragraphs.length - 1, room); count > 0; count -= 1) {
    const shown = [...listing(count), ...counted(paragraphs.length - count)];
    if (shown.length <= room) return { size, lines: shown };
  }
  const last = counted(paragraphs.length - 1);
  return { size, lines: [...cut(listing(1), Math.max(1, room - last.length)), ...last] };
}

function shortened(line: FittedLine, most: number, widthOf: (line: FittedLine) => number): FittedLine {
  const characters = Array.from(line.text);
  const kept = fitting(characters, (text) => widthOf({ ...line, text: text + CUT_MARK }) <= most);
  return { ...line, text: characters.slice(0, kept).join('') + CUT_MARK };
}
