import { writeFileSync } from 'node:fs';
import { decodePDFRawStream, PDFContext, PDFDocument, type PDFPage, PDFRawStream } from 'pdf-lib';
import type { JoinAnswer, JoinRequest, RefusedFile } from './label-joiner';

/*
 * The process that reads the carriers' PDFs, started by `label-joiner.ts` with an empty environment and a small heap.
 * It imports only types from our code and uses no syntax that needs compiling (no parameter properties), so Node also runs
 * it from source, as the tests do.
 */

/** Zlib's two header bytes: the least a stream needs to be opened. */
const ZLIB_HEADER = Uint8Array.of(0x78, 0x9c);

interface Unpacking {
  readonly buffer: Uint8Array;
  ensureBuffer: (this: Unpacking, requested: number) => Uint8Array;
}

/** The class every stream pdf-lib unpacks is made of; it does not export it. */
function unpackingClass(): Unpacking {
  const dict = PDFContext.create().obj({ Filter: 'FlateDecode' });
  let found: object | null = decodePDFRawStream(PDFRawStream.of(dict, ZLIB_HEADER));
  while (found !== null && !Object.hasOwn(found, 'ensureBuffer')) found = Object.getPrototypeOf(found) as object | null;
  if (found === null) throw new Error('pdf-lib unpacks streams in a way we do not know');
  return found as Unpacking;
}

/** Counts the bytes a file makes us hold beside the heap, whose limit does not see them. */
class ByteBudget {
  private unpackLeft = 0;
  private streamLeft = 0;
  isOver = false;

  constructor() {
    const spend = (kind: 'unpackLeft' | 'streamLeft', bytes: number): void => {
      this.isOver ||= bytes > this[kind];
      if (this.isOver) throw new Error('The file unpacks to too much');
      this[kind] -= bytes;
    };
    const unpacking = unpackingClass();
    const grow = unpacking.ensureBuffer;
    unpacking.ensureBuffer = function (this: Unpacking, requested) {
      // A buffer that grows is at least doubled.
      const more = Math.max(requested, 2 * this.buffer.byteLength) - this.buffer.byteLength;
      if (requested > this.buffer.byteLength) spend('unpackLeft', more);
      return grow.call(this, requested);
    };
    const streamOf = PDFRawStream.of;
    PDFRawStream.of = (dict, contents) => {
      spend('streamLeft', contents.byteLength);
      return streamOf(dict, contents);
    };
  }

  /**
   * For the next file. Its streams are parts of it, read once and copied once: PDF allows none among packed objects, so
   * more than that is no label.
   */
  renew(file: Uint8Array, unpackedBytesMax: number): void {
    this.unpackLeft = unpackedBytesMax;
    this.streamLeft = 2 * file.byteLength;
    this.isOver = false;
  }
}

/** The pages of one carrier's file, copied for `into`, or why there are none. */
async function pagesOf(
  file: Uint8Array,
  into: PDFDocument,
  {
    budget,
    pagesMax,
    unpackedBytesMax,
  }: { readonly budget: ByteBudget } & Pick<JoinRequest, 'pagesMax' | 'unpackedBytesMax'>,
): Promise<PDFPage[] | Omit<RefusedFile, 'index'>> {
  budget.renew(file, unpackedBytesMax);
  try {
    const source = await PDFDocument.load(file);
    // pdf-lib skips an object it could not read, so the budget may be over without an error.
    if (budget.isOver) return { reason: 'unpacks_too_large' };
    const pages = source.getPageCount();
    if (pages === 0) return { reason: 'unreadable' };
    if (pages > pagesMax) return { reason: 'too_many_pages' };
    return await into.copyPages(source, source.getPageIndices());
  } catch (error: unknown) {
    if (budget.isOver) return { reason: 'unpacks_too_large' };
    // Only the class: pdf-lib quotes what it could not read, and the file is a buyer's label.
    return { reason: 'unreadable', errorClass: error instanceof Error ? error.name : typeof error };
  }
}

async function join({ own, theirs, answerBytesMax, ...limits }: JoinRequest): Promise<JoinAnswer> {
  const into = await PDFDocument.create();
  const budget = new ByteBudget();
  const refused: RefusedFile[] = [];
  const places: (PDFPage[] | null)[] = [];
  for (const [index, file] of theirs.entries()) {
    const read = file === null ? null : await pagesOf(file, into, { budget, ...limits });
    if (read !== null && 'reason' in read) refused.push({ index, ...read });
    places.push(Array.isArray(read) ? read : null);
  }
  budget.renew(own, limits.unpackedBytesMax);
  const ours = places.flatMap((pages, index) => (pages === null ? [index] : []));
  // In one copy, so our pages share their fonts.
  const copied = await into.copyPages(await PDFDocument.load(own), ours);
  for (const pages of places) for (const page of pages ?? copied.splice(0, 1)) into.addPage(page);
  const pdf = await into.save();
  if (pdf.byteLength > answerBytesMax) throw new Error('The labels are too large together');
  const { user, system } = process.cpuUsage();
  return { pdf, refused, cpu: user + system };
}

try {
  // When the container runs out of memory, the kernel ends this process and not the worker.
  writeFileSync('/proc/self/oom_score_adj', '1000');
} catch {
  // Not Linux: a developer's machine has no such file.
}
process.once('message', (request: JoinRequest) => {
  // An error here ends the process, which its parent reads as a crash.
  void join(request).then((answer) => process.send?.(answer));
});
