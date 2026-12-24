import { setImmediate } from 'node:timers/promises';
import { TRACKING_ERROR_CODES } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { grayscale, PDFDocument, type PDFPage } from 'pdf-lib';
import { TrackingRefusalError } from '../../domain/errors';
import { code128B, isCode128B } from '../../domain/labels/code128';
import { fitText, LINE_HEIGHT, type TextBox } from '../../domain/labels/fit-text';
import layout from '../../domain/labels/label-layout.json';
import {
  LABEL_HEADINGS,
  type LabelField,
  labelTextsOf,
  moreItemsOf,
  type ParcelLabel,
} from '../../domain/labels/label-model';
import type { LabelRenderer } from '../../domain/ports/labels.port';
import { type FontPair, labelFontsOf } from './label-fonts';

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

/** The pages of a carrier's PDF, copied for `into`; one that is damaged or encrypted is no label, today or on a retry. */
async function pagesOf(label: Uint8Array, into: PDFDocument): Promise<PDFPage[]> {
  try {
    const source = await PDFDocument.load(label);
    return await into.copyPages(source, source.getPageIndices());
  } catch (error: unknown) {
    const { name: errorClass, message: said } = error instanceof Error ? error : { name: typeof error, message: '' };
    // pdf-lib quotes the values it could not read, and the file is a buyer's label.
    const message = said.replace(/".*"/gs, '"…"');
    Logger.warn(JSON.stringify({ event: 'parcel.labels.pdf_unusable', errorClass, message }), 'Tracking');
    throw new TrackingRefusalError(TRACKING_ERROR_CODES.CARRIER_LABEL_UNAVAILABLE);
  }
}

/** {@link LabelRenderer} with pdf-lib (D5210), one page a label of ours, a carrier's as they are; where everything goes is `label-layout.json` (D5211). */
@Injectable()
export class PdfLabelRenderer implements LabelRenderer {
  async render(labels: readonly (ParcelLabel | Uint8Array)[]): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    const fonts = await labelFontsOf(pdf);
    const { width, height } = layout.pageMm;
    for (const label of labels) {
      if (label instanceof Uint8Array) {
        for (const page of await pagesOf(label, pdf)) pdf.addPage(page);
        continue;
      }
      const page = pdf.addPage([points(width), points(height)]);
      drawBarcode(page, label.trackingNumber);
      write(page, fonts.bold, label.trackingNumber, { box: placed(layout.trackingNumber), align: 'center' });
      const texts = labelTextsOf(label);
      for (const field of FIELDS) {
        this.drawField(page, fonts, field, texts[field]);
        // Drawing is CPU work: let the worker's other jobs and lock renewals in between.
        await setImmediate();
      }
    }
    return pdf.save();
  }

  /** A heading in French on the left and Arabic on the right, and the value below. */
  private drawField(
    page: PDFPage,
    fonts: { readonly regular: FontPair; readonly bold: FontPair },
    field: LabelField,
    text: string,
  ): void {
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
      ...(field === 'items' && { more: moreItemsOf }),
    });
  }
}
