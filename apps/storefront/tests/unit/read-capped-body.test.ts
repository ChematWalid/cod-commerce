import { describe, expect, it } from 'vitest';
import { readCappedBody } from '../../src/store-api/read-capped-body';

const LIMIT = 16;

/** A stream that sends `chunks` one by one and records whether the reader cancelled it. */
function streamOf(chunks: readonly Uint8Array[]): { stream: ReadableStream<Uint8Array>; cancelled: () => boolean } {
  let cancelled = false;
  let index = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index];
      index += 1;
      if (chunk === undefined) controller.close();
      else controller.enqueue(chunk);
    },
    cancel() {
      cancelled = true;
    },
  });
  return { stream, cancelled: () => cancelled };
}

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('readCappedBody', () => {
  it('reads a body under the cap as text, across chunks', async () => {
    // Arrange
    const { stream } = streamOf([encode('{"a":'), encode('1}')]);
    // Act
    const result = await readCappedBody(stream, LIMIT);
    // Assert
    expect(result).toEqual({ ok: true, text: '{"a":1}' });
  });

  it('reads a body of exactly the cap', async () => {
    const { stream } = streamOf([encode('x'.repeat(LIMIT))]);
    await expect(readCappedBody(stream, LIMIT)).resolves.toEqual({ ok: true, text: 'x'.repeat(LIMIT) });
  });

  it('stops and cancels the stream as soon as the bytes pass the cap, whatever the declared length', async () => {
    // Arrange
    const { stream, cancelled } = streamOf([encode('x'.repeat(10)), encode('x'.repeat(10)), encode('never read')]);
    // Act
    const result = await readCappedBody(stream, LIMIT);
    // Assert
    expect(result).toEqual({ ok: false, reason: 'too_large' });
    expect(cancelled()).toBe(true);
  });

  it('counts bytes, not characters: multi-byte text past the cap is refused', async () => {
    // Arrange: 9 Arabic letters are 18 bytes in UTF-8.
    const { stream } = streamOf([encode('ب'.repeat(9))]);
    // Act and Assert
    await expect(readCappedBody(stream, LIMIT)).resolves.toEqual({ ok: false, reason: 'too_large' });
  });

  it('refuses bytes that are not UTF-8', async () => {
    const { stream } = streamOf([new Uint8Array([0xff, 0xfe, 0x00])]);
    await expect(readCappedBody(stream, LIMIT)).resolves.toEqual({ ok: false, reason: 'not_text' });
  });

  it('reads a missing body as empty text', async () => {
    await expect(readCappedBody(null, LIMIT)).resolves.toEqual({ ok: true, text: '' });
  });
});
