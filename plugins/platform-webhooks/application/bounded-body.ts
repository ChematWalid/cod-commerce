import type { IncomingMessage } from 'node:http';

/** How many times its ceiling an oversized body may stream before the connection is dropped. */
const DRAIN_CEILING_FACTOR = 4;

/** A header's value; a repeated header is joined by commas, which fails a signature over it. */
export function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value.join(',') : value;
}

/**
 * The body, or `undefined` when it is larger than `ceiling`. A body announced as too large is not read at all; one
 * that grows past the ceiling while streaming is drained without being kept, because leaving the loop would destroy
 * the socket and the 413 could be lost as a reset. The drain stops at {@link DRAIN_CEILING_FACTOR} times the ceiling,
 * where the stream is destroyed: a caller that never stops sending cannot hold the connection open.
 */
export async function readBody(req: IncomingMessage, ceiling: number): Promise<Buffer | undefined> {
  if (Number(header(req, 'content-length') ?? 0) > ceiling) return undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  let tooLarge = false;
  for await (const chunk of req as AsyncIterable<Buffer | string>) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buffer.length;
    if (size > ceiling) {
      tooLarge = true;
      chunks.length = 0;
    }
    if (size > ceiling * DRAIN_CEILING_FACTOR) break;
    if (!tooLarge) chunks.push(buffer);
  }
  return tooLarge ? undefined : Buffer.concat(chunks);
}
