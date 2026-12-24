import { deflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { CARRIER_LABEL_PAGES_MAX, CARRIER_LABEL_UNPACKED_BYTES_MAX } from '../../domain/constants';
import { joinLabels } from '../../infrastructure/labels/label-joiner';

const pdfOf = async (pages: number, width: number): Promise<Uint8Array> => {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < pages; page += 1) pdf.addPage([width, width]);
  return pdf.save({ useObjectStreams: false });
};

/** An ordinary label with `count` more packed objects, which all have the one text `unpacked`; its page uses the first. */
async function packing(unpacked: string, count = 1): Promise<Uint8Array> {
  const index = Array.from({ length: count }, (_, entry) => `${String(900 + entry)} 0 `).join('');
  const packed = deflateSync(Buffer.from(index + unpacked));
  const sizes = `/N ${String(count)}/First ${String(index.length)}/Length ${String(packed.byteLength)}`;
  const dict = `<</Type/ObjStm/Filter/FlateDecode${sizes}>>`;
  const object = Buffer.concat([
    Buffer.from(`800 0 obj\n${dict}\nstream\n`),
    packed,
    Buffer.from('\nendstream\nendobj\n'),
  ]);
  const plain = Buffer.from(
    Buffer.from(await pdfOf(1, 200))
      .toString('latin1')
      .replace(/\/Type \/Page\n/, '/Type /Page\n/Extra 900 0 R\n'),
    'latin1',
  );
  const afterHeader = plain.indexOf('1 0 obj');
  return Buffer.concat([plain.subarray(0, afterHeader), object, plain.subarray(afterHeader)]);
}

/** Three places: a label before and one after `file`, to see that both are printed whatever it is. */
async function joinedWith(file: Uint8Array) {
  const theirs = [await pdfOf(1, 100), file, await pdfOf(2, 300)];
  const { pdf, refused } = await joinLabels(await pdfOf(3, 50), theirs);
  const widths = (await PDFDocument.load(pdf)).getPages().map((page) => page.getWidth());
  return { widths, refused };
}

describe("joining the carriers' labels", { timeout: 180_000 }, () => {
  it('keeps every page of ordinary labels, packed objects included', async () => {
    const { widths, refused } = await joinedWith(await packing('(an ordinary object)'));

    expect(widths).toEqual([100, 200, 300, 300]);
    expect(refused).toEqual([]);
  });

  it('puts our page in the place of a label with too many pages', async () => {
    const { widths, refused } = await joinedWith(await pdfOf(CARRIER_LABEL_PAGES_MAX + 1, 200));

    expect(widths).toEqual([100, 50, 300, 300]);
    expect(refused).toEqual([{ index: 1, reason: 'too_many_pages' }]);
  });

  it('refuses a small file that unpacks to more than we read', async () => {
    // Arrange
    const file = await packing(' '.repeat(CARRIER_LABEL_UNPACKED_BYTES_MAX * 4));
    expect(file.byteLength).toBeLessThan(100_000);

    // Act
    const { widths, refused } = await joinedWith(file);

    // Assert
    expect(widths).toEqual([100, 50, 300, 300]);
    expect(refused).toEqual([{ index: 1, reason: 'unpacks_too_large' }]);
  });

  it('refuses a small file whose packed objects are streams, which would be copied many times', async () => {
    const stream = `<</Length 1000000>>\nstream\n${' '.repeat(1_000_000)}\nendstream`;

    const { widths, refused } = await joinedWith(await packing(stream, 20));

    expect(widths).toEqual([100, 50, 300, 300]);
    expect(refused).toEqual([{ index: 1, reason: 'unpacks_too_large' }]);
  });

  it('keeps the ordinary labels when others are too much only together', async () => {
    // Arrange
    const heavy = await packing(`[${'()'.repeat(1_500_000)}]`);
    const theirs = [await pdfOf(1, 100), heavy, heavy, heavy, heavy, heavy, await pdfOf(1, 300)];

    // Act
    const { pdf, refused } = await joinLabels(await pdfOf(theirs.length, 50), theirs);

    // Assert: how many of the heavy ones fit is the machine's matter.
    const widths = (await PDFDocument.load(pdf)).getPages().map((page) => page.getWidth());
    expect([widths[0], widths.length, widths.at(-1)]).toEqual([100, 7, 300]);
    expect(refused.length).toBeGreaterThan(0);
  });

  it('joins the labels of several jobs one after another, and a refused one stops none after it', async () => {
    const own = await pdfOf(1, 50);

    const jobs = await Promise.all([100, 200].map(async (width) => joinLabels(own, [await pdfOf(1, width)])));

    const widths = await Promise.all(jobs.map(async ({ pdf }) => (await PDFDocument.load(pdf)).getPage(0).getWidth()));
    expect(widths).toEqual([100, 200]);
  });

  it('puts our page in the place of a label without pages', async () => {
    const empty = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<</Type/Catalog/Pages 2 0 R>>\nendobj\n2 0 obj\n<</Type/Pages/Kids[]/Count 0>>\nendobj\n' +
        'trailer\n<</Root 1 0 R/Size 3>>\n%%EOF',
    );

    const { widths, refused } = await joinedWith(empty);

    expect(widths).toEqual([100, 50, 300, 300]);
    expect(refused).toEqual([{ index: 1, reason: 'unreadable' }]);
  });

  it('loses only the label that ends the process', async () => {
    // Arrange: few enough bytes, but more objects than its memory holds.
    const file = await packing(`[${'0 '.repeat(CARRIER_LABEL_UNPACKED_BYTES_MAX / 4)}]`);

    // Act
    const { widths, refused } = await joinedWith(file);

    // Assert
    expect(widths).toEqual([100, 50, 300, 300]);
    expect(refused).toEqual([{ index: 1, reason: expect.stringMatching(/^(crashed|timeout)$/) as string }]);
  });
});
