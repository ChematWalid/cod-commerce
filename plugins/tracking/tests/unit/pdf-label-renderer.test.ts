import { formatDzd } from '@cod/shared';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { directionOf } from '../../domain/labels/visual-runs';
import { LABEL_HEADINGS, labelTextsOf, moreItemsOf, type ParcelLabel } from '../../domain/labels/label-model';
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
  items: [{ label: 'Montre é', quantity: 2 }],
};

describe('PdfLabelRenderer', () => {
  it('draws one A6 page per label, whatever its buyer typed', async () => {
    // Arrange
    const odd = { ...label, trackingNumber: 'é', recipient: '漢 🎁', address: null, items: [] };

    // Act
    const pdf = await PDFDocument.load(await new PdfLabelRenderer().render([label, odd, label]));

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
    const joined = await new PdfLabelRenderer().render([label, await theirs.save(), label]);

    // Assert
    const widths = (await PDFDocument.load(joined)).getPages().map((page) => Math.round(page.getWidth()));
    expect(widths).toEqual([298, 200, 200, 298]);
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
      opening,
      refused,
      formatDzd('fr', 1_234_500),
      '2 × a[…]',
      moreItemsOf(1),
      moreItemsOf(5),
    ].flatMap((text) =>
      [regular, bold].flatMap((font) => font.runsOf({ text, direction: directionOf(text) }, 1).map((run) => run.text)),
    );

    // Assert
    expect(drawn.filter((text) => text.includes('?'))).toEqual([]);
  });
});
