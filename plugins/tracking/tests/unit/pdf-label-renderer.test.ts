import { formatDzd } from '@cod/shared';
import { Logger } from '@vendure/core';
import { PDFDocument, PDFPage } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import layout from '../../domain/labels/label-layout.json';
import { directionOf } from '../../domain/labels/visual-runs';
import {
  LABEL_HEADINGS,
  labelTextsOf,
  moreTextOf,
  type ParcelLabel,
  UNPRINTABLE_LABEL,
} from '../../domain/labels/label-model';
import { labelFontsOf } from '../../infrastructure/labels/label-fonts';
import { PdfLabelRenderer } from '../../infrastructure/labels/pdf-label-renderer';

const label: ParcelLabel = {
  carrier: 'توصيل خاص',
  orderNumber: '1001',
  orderedAt: new Date('2026-12-21T23:30:00Z'),
  trackingNumber: 'PC-00000001',
  recipient: 'محمد بن عمر',
  phone: '0555000111',
  wilaya: '09 Blida',
  commune: 'Boufarik',
  address: 'حي (ب) 12/أ شارع 12 Bd Khemisti',
  collect: 4500,
  openingAllowed: true,
  items: [{ label: 'Montre é', quantity: 2, components: [] }],
};

const MM_PER_POINT = 25.4 / 72;
const { xMm, yMm, widthMm, heightMm } = layout.fields.items;

async function drawnItemLinesOf(items: ParcelLabel['items']): Promise<string[]> {
  const draw = vi.spyOn(PDFPage.prototype, 'drawText');
  await new PdfLabelRenderer().render([{ label: { ...label, items } }]);
  const lines = new Map<number, string>();
  for (const [text, { x = 0, y = 0 } = {}] of draw.mock.calls) {
    const [left, top] = [x * MM_PER_POINT, layout.pageMm.height - y * MM_PER_POINT];
    if (top < yMm + layout.headingHeightMm) continue;
    expect(top).toBeLessThanOrEqual(yMm + heightMm);
    expect(left).toBeGreaterThanOrEqual(xMm);
    expect(left).toBeLessThan(xMm + widthMm);
    lines.set(y, (lines.get(y) ?? '') + text);
  }
  return [...lines].sort(([above], [below]) => below - above).map(([, text]) => text);
}
const products = (count: number, name: string) =>
  Array.from({ length: count }, (_, index) => ({ label: `${name} ${String(index + 1)}`, quantity: 2 }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PdfLabelRenderer', { timeout: 60_000 }, () => {
  it('draws one A6 page per label, whatever its buyer typed', async () => {
    // Arrange
    const odd = { ...label, trackingNumber: 'é', recipient: '漢 🎁', address: null, items: [] };

    // Act
    const pdf = await PDFDocument.load(
      (await new PdfLabelRenderer().render([{ label }, { label: odd }, { label }])).pdf,
    );

    // Assert
    expect(pdf.getPageCount()).toBe(3);
    const { width, height } = pdf.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([298, 420]);
  });

  it("puts a carrier's pages between ours, as they are", async () => {
    // Arrange
    const theirs = await PDFDocument.create();
    theirs.addPage([200, 100]);
    theirs.addPage([200, 100]);

    // Act
    const { pdf, refused } = await new PdfLabelRenderer().render([
      { label },
      { label, carrierPdf: await theirs.save() },
      { label },
    ]);

    // Assert
    const widths = (await PDFDocument.load(pdf)).getPages().map((page) => Math.round(page.getWidth()));
    expect(widths).toEqual([298, 200, 200, 298]);
    expect(refused).toBe(0);
  });

  it("prints a page of ours for a carrier's label it cannot print, and logs why but nothing the file says", async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const damaged = Buffer.from('%PDF-1.4 (Synthetic Buyer) cut short');

    // Act
    const { pdf, refused } = await new PdfLabelRenderer().render([
      { label },
      { label, carrierPdf: damaged },
      { label, carrierPdf: null },
    ]);

    // Assert
    const widths = (await PDFDocument.load(pdf)).getPages().map((page) => Math.round(page.getWidth()));
    expect(widths).toEqual([298, 298, 298]);
    expect(refused).toBe(2);
    expect(warn.mock.calls.map(([line]) => JSON.parse(line) as unknown)).toEqual([
      {
        event: 'parcel.labels.pdf_unusable',
        reason: 'unreadable',
        bytes: damaged.byteLength,
        errorClass: expect.stringMatching(/Error$/) as string,
      },
    ]);
  });

  it.each([
    ['English', 'Summer pack', 'Cotton shirt'],
    ['Arabic', 'حزمة الصيف', 'قميص قطني'],
  ])('draws a pack of 10 products whole, a line each: %s', async (_language, pack, name) => {
    const lines = await drawnItemLinesOf([{ label: pack, quantity: 2, components: products(10, name) }]);

    expect(lines).toHaveLength(11);
    expect(lines.filter((line) => line.includes('-'))).toHaveLength(10);
    expect(lines.join('\n')).not.toMatch(/autre|\[…\]/);
  });

  it.each([
    ['English', 'Summer pack', 'Cotton shirt with long sleeves and a pocket'],
    ['Arabic', 'حزمة الصيف', 'قميص قطني بأكمام طويلة وجيب على الصدر'],
  ])('says how many it leaves out when two packs are too long for the label: %s', async (_language, pack, name) => {
    const items = [1, 2].map((quantity) => ({ label: pack, quantity, components: products(10, name) }));

    const lines = await drawnItemLinesOf(items);

    const hidden = 20 - lines.filter((line) => line.includes('-')).length;
    expect(lines.at(-1)).toContain(`+ ${String(hidden)} autres`);
  });

  it('has a glyph for every text of ours', async () => {
    // Arrange
    const { regular, bold } = await labelFontsOf(await PDFDocument.create());
    const { opening } = labelTextsOf(label);
    const refused = labelTextsOf({ ...label, openingAllowed: false }).opening;
    const headings = Object.values(LABEL_HEADINGS).flatMap(({ fr, ar }) => [fr, ar]);

    // Act
    const drawn = [
      ...headings,
      ...Object.values(UNPRINTABLE_LABEL),
      opening,
      refused,
      formatDzd('fr', 1_234_500),
      '- 2 × a[…]',
      moreTextOf(1),
      moreTextOf(5),
      labelTextsOf({ ...label, items: [{ label: 'a', quantity: 2, components: products(1, 'b') }] }).items,
    ].flatMap((text) =>
      [regular, bold].flatMap((font) => font.runsOf({ text, direction: directionOf(text) }, 1).map((run) => run.text)),
    );

    // Assert
    expect(drawn.filter((text) => text.includes('?'))).toEqual([]);
  });
});
