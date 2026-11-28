/** A body read within the cap, or why it was refused. */
export type CappedBody =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly reason: 'too_large' | 'not_text' };

async function chunksWithin(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  limitBytes: number,
): Promise<Uint8Array[] | null> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    total += next.value.byteLength;
    if (total > limitBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(next.value);
  }
  return chunks;
}

function utf8TextOf(chunks: readonly Uint8Array[]): string | null {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    return chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join('') + decoder.decode();
  } catch (error: unknown) {
    // Bytes that are not UTF-8 are a crafted body, refused as such; nothing worth logging.
    if (error instanceof TypeError) return null;
    throw error;
  }
}

/**
 * Reads a request body as UTF-8 text, counting bytes as they arrive and cancelling the stream as soon as they pass
 * `limitBytes`, so a client can never make the relay buffer more, whatever `Content-Length` it declares or omits.
 */
export async function readCappedBody(
  stream: ReadableStream<Uint8Array> | null,
  limitBytes: number,
): Promise<CappedBody> {
  if (stream === null) return { ok: true, text: '' };
  const chunks = await chunksWithin(stream.getReader(), limitBytes);
  if (chunks === null) return { ok: false, reason: 'too_large' };
  const text = utf8TextOf(chunks);
  return text === null ? { ok: false, reason: 'not_text' } : { ok: true, text };
}
