import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import type { OutboxPayload } from '../outbox/payload';

/** Why goods come back: the parcel was not delivered, staff said the buyer sends them, or the courier swapped them. */
export const RETURN_KINDS = ['undelivered', 'after-delivery', 'exchange'] as const;
export type ReturnKind = (typeof RETURN_KINDS)[number];

/** One variant of a processed return, every expected unit counted once. Vendure core ids. */
export interface ReturnLine {
  /** Null on an order recorded before its products were kept. */
  readonly productId: string | null;
  readonly variantId: string;
  readonly restockQty: number;
  readonly damagedQty: number;
  readonly missingQty: number;
}

/** `product:variant:restock:damaged:missing` per line; an unknown product is left empty. */
const LINE = String.raw`\d*:\d+:\d+:\d+:\d+`;
const LINES_TEXT = new RegExp(`^${LINE}(,${LINE})*$`);
const quantity = z.int().min(0);
const linesSchema = z.array(
  z.strictObject({
    productId: coreIdSchema.nullable(),
    variantId: coreIdSchema,
    restockQty: quantity,
    damagedQty: quantity,
    missingQty: quantity,
  }),
);

const lineOf = (text: string) => {
  const [productId, variantId, restock, damaged, missing] = text.split(':');
  return {
    productId: productId === '' ? null : productId,
    variantId,
    restockQty: Number(restock),
    damagedQty: Number(damaged),
    missingQty: Number(missing),
  };
};

const textOf = (line: ReturnLine): string =>
  [line.productId ?? '', line.variantId, line.restockQty, line.damagedQty, line.missingQty].join(':');

/**
 * The payload of a `return.processed` outbox event: ids and quantities, no buyer value. The outbox takes flat payloads
 * only, so `lines` travels as text; parsing gives consumers {@link ReturnLine}s. One event per processed return: a
 * consumer dedupes on `returnId`, never on the order (D5303).
 */
export const returnProcessedPayloadSchema = z.strictObject({
  returnId: idSchema,
  codOrderId: idSchema,
  orderId: coreIdSchema,
  storeId: idSchema,
  /**
   * The parcel that brought the goods: for an `exchange` it is the exchange order's, while `codOrderId` and `orderId`
   * are the original's. Null when the buyer brought them (`after-delivery`) or the order has no parcel at a carrier.
   */
  parcelId: idSchema.nullable(),
  /** The order the goods were swapped for; null unless `kind` is `exchange`. */
  exchangeOrderId: idSchema.nullable(),
  kind: z.enum(RETURN_KINDS),
  processedAt: z.iso.datetime({ offset: true }),
  lines: z
    .string()
    .regex(LINES_TEXT)
    .transform((text) => text.split(',').map(lineOf))
    .pipe(linesSchema),
});

/** A parsed `return.processed` payload; see {@link returnProcessedPayloadSchema}. */
export type ReturnProcessedPayload = Omit<z.output<typeof returnProcessedPayloadSchema>, 'lines'> & {
  readonly lines: readonly ReturnLine[];
};

/** What a publisher hands the outbox for `event`. @throws ZodError when a consumer could not read it back. */
export function returnProcessedPayloadOf(event: ReturnProcessedPayload): OutboxPayload {
  const payload = { ...event, lines: event.lines.map(textOf).join(',') };
  returnProcessedPayloadSchema.parse(payload);
  return payload;
}
