import { setImmediate } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import { grayscale, PDFDocument, type PDFPage } from 'pdf-lib';
import { code128B, isCode128B } from '../../domain/labels/code128';
import { fitText, LINE_HEIGHT, type TextBox } from '../../domain/labels/fit-text';
import layout from '../../domain/labels/label-layout.json';
import {
  LABEL_HEADINGS,
  type LabelField,
  labelTextsOf,
  moreItemsOf,
  type ParcelLabel,
  UNPRINTABLE_LABEL,
} from '../../domain/labels/label-model';
import type { LabelRenderer, LabelSheet } from '../../domain/ports/labels.port';
import { type FontPair, labelFontsOf } from './label-fonts';
import { joinLabels } from './label-joiner';
import { labelRefused } from './label-refused.log';

type Align = 'start' | 'left' | 'right' | 'center';
/** A box in points, its origin at the page's top left. */
interface PlacedBox extends TextBox {
  readonly x: number;
  readonly y: number;
}

const POINTS_PER_MM = 72 / 25.4;
/** How much of a line lies above the baseline. */
const ASCENT = 0.98;
const FIELDS = Object.keys(layout.fields) as LabelField[];
const BLACK = grayscale(0);

const points = (mm: number): number => mm * POINTS_PER_MM;

interface BoxData {
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly size: number;
  readonly minSize: number;
}
const placed = ({ xMm, yMm, widthMm, heightMm, size, minSize }: BoxData): PlacedBox => ({
  x: points(xMm),
  y: points(yMm),
  width: points(widthMm),
  height: points(heightMm),
  size,
  minSize,
});

/** Where a text goes; `more` ends a list that does not fit. */
interface Slot {
  readonly box: PlacedBox;
  readonly align: Align;
  readonly more?: (hidden: number) => string;
}

interface FieldValue extends Pick<Slot, 'more'> {
  readonly text: string;
}

/** Writes `text` in its box, shrunk to fit; `start` sets an Arabic paragraph right and a Latin one left. */
function write(page: PDFPage, fonts: FontPair, text: string, { box, align, more }: Slot): void {
  const { size, lines } = fitText(text, box, (line, at) => fonts.widthOf(line, at), more);
  lines.forEach((line, index) => {
    const runs = fonts.runsOf(line, size);
    const free = box.width - runs.reduce((sum, { width }) => sum + width, 0);
    const side = align === 'start' ? (line.direction === 'rtl' ? 'right' : 'left') : align;
    let x = box.x + (side === 'left' ? 0 : side === 'right' ? free : free / 2);
    const y = page.getHeight() - box.y - (index * LINE_HEIGHT + ASCENT) * size;
    for (const run of runs) {
      page.drawText(run.text, { x, y, size, font: run.font, color: BLACK });
      x += run.width;
    }
  });
}

/** The bars, as wide as the box; its quiet zones are the page's white around it. */
function drawBarcode(page: PDFPage, value: string): void {
  // The number stays readable below; a courier types it.
  if (!isCode128B(value)) return;
  const widths = code128B(value);
  const { x, y, width, height } = layout.barcodeMm;
  const module = points(width) / widths.reduce((sum, bar) => sum + bar, 0);
  let left = points(x);
  widths.forEach((bar, index) => {
    if (index % 2 === 0) {
      const bottom = page.getHeight() - points(y + height);
      page.drawRectangle({ x: left, y: bottom, width: bar * module, height: points(height), color: BLACK });
    }
    left += bar * module;
  });
}

interface Fonts {
  readonly regular: FontPair;
  readonly bold: FontPair;
}

/**
 * {@link LabelRenderer} with pdf-lib (D5210), one page a label of ours, a carrier's as they are; where everything goes is
 * `label-layout.json` (D5211). A carrier's PDF is never read here but in a process of its own.
 */
@Injectable()
export class PdfLabelRenderer implements LabelRenderer {
  async render(sheets: readonly LabelSheet[]): Promise<{ pdf: Uint8Array; refused: number }> {
    const own = await PDFDocument.create();
    const fonts = await labelFontsOf(own);
    for (const { label, carrierPdf } of sheets) {
      const page = own.addPage([points(layout.pageMm.width), points(layout.pageMm.height)]);
      write(page, fonts.bold, label.trackingNumber, { box: placed(layout.trackingNumber), align: 'center' });
      if (carrierPdf === undefined) await this.drawLabel(page, fonts, label);
      else this.drawStandIn(page, fonts, label);
      // Drawing is CPU work: let the worker's other jobs and lock renewals in between.
      await setImmediate();
    }
    const ours = await own.save();
    const theirs = sheets.map(({ carrierPdf }) => carrierPdf ?? null);
    // Those refused before they came here.
    const missing = sheets.filter(({ carrierPdf }) => carrierPdf === null).length;
    if (theirs.every((file) => file === null)) return { pdf: ours, refused: missing };
    const { pdf, refused } = await joinLabels(ours, theirs);
    for (const { index, reason, errorClass } of refused) {
      labelRefused({ reason, errorClass, bytes: theirs[index]?.byteLength ?? 0 });
    }
    return { pdf, refused: missing + refused.length };
  }

  private async drawLabel(page: PDFPage, fonts: Fonts, label: ParcelLabel): Promise<void> {
    drawBarcode(page, label.trackingNumber);
    const texts = labelTextsOf(label);
    for (const field of FIELDS) {
      this.drawField(page, fonts, field, {
        text: texts[field],
        ...(field === 'items' && { more: (hiddenLines) => moreItemsOf(label, hiddenLines) }),
      });
      await setImmediate();
    }
  }

  /** The page of a carrier's label we could not print. No barcode: it must not go on a parcel. */
  private drawStandIn(page: PDFPage, fonts: Fonts, label: ParcelLabel): void {
    const { carrier, orderNumber } = labelTextsOf(label);
    this.drawField(page, fonts, 'carrier', { text: carrier });
    this.drawField(page, fonts, 'orderNumber', { text: orderNumber });
    write(page, fonts.bold, UNPRINTABLE_LABEL.fr, { box: placed(layout.fields.address), align: 'start' });
    write(page, fonts.bold, UNPRINTABLE_LABEL.ar, { box: placed(layout.fields.items), align: 'start' });
  }

  /** A heading in French on the left and Arabic on the right, and the value below. */
  private drawField(page: PDFPage, fonts: Fonts, field: LabelField, { text, more }: FieldValue): void {
    const data = layout.fields[field];
    const box = placed(data);
    const headingHeight = points(layout.headingHeightMm);
    const heading = { ...box, height: headingHeight, size: layout.headingSize, minSize: layout.headingSize };
    write(page, fonts.regular, LABEL_HEADINGS[field].fr, { box: heading, align: 'left' });
    write(page, fonts.regular, LABEL_HEADINGS[field].ar, { box: heading, align: 'right' });
    const value = { ...box, y: box.y + headingHeight, height: box.height - headingHeight };
    write(page, data.bold ? fonts.bold : fonts.regular, text, {
      box: value,
      align: 'start',
      ...(more !== undefined && { more }),
    });
  }
}
