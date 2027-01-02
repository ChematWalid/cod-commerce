import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { STOCK_ITEM_NAME_MAX } from '../inventory/limits';
import { STOCK_REASONS } from '../inventory/reasons';

export interface CorrectedStockEntry {
  readonly movementId: string;
  readonly recordedAt: string;
  readonly units: number;
  readonly isAlreadyPaid: boolean;
}

const CORRECTED_ENTRY_TEXT = /^\d+,[^,]+,-?\d+,(true|false)$/;
const correctedEntrySchema = z
  .string()
  .regex(CORRECTED_ENTRY_TEXT)
  .transform((text): unknown => {
    const [movementId, recordedAt, units, isAlreadyPaid] = text.split(',');
    return { movementId, recordedAt, units: Number(units), isAlreadyPaid: isAlreadyPaid === 'true' };
  })
  .pipe(
    z.object({
      movementId: idSchema,
      recordedAt: z.iso.datetime({ offset: true }),
      units: z.int(),
      isAlreadyPaid: z.boolean(),
    }),
  );

/** `corrects` as an event carries it: the outbox takes flat payloads only, so it travels as text. */
export const correctedStockEntryTextOf = (entry: CorrectedStockEntry): string =>
  [entry.movementId, entry.recordedAt, entry.units, entry.isAlreadyPaid].join(',');

/** One `stock.movement_recorded` event per movement; `unitCost` is in whole DZD. `corrects` names the stock entry a correction is of, and by how many units its purchase changed. */
export const stockMovementRecordedPayloadSchema = z.object({
  movementId: idSchema,
  storeId: idSchema,
  itemType: z.enum(['variant', 'package']),
  itemId: z.string().regex(/^\d{1,19}$/),
  itemName: z.string().max(STOCK_ITEM_NAME_MAX),
  productId: coreIdSchema.nullable(),
  bucket: z.enum(['shelf', 'damaged', 'carrier']),
  direction: z.enum(['in', 'out', 'none']),
  quantity: z.int().min(0),
  unitCost: z.int().min(0).nullable(),
  reason: z.enum(STOCK_REASONS),
  isAlreadyPaid: z.boolean().default(false),
  codOrderId: idSchema.nullable(),
  parcelId: idSchema.nullable(),
  returnId: idSchema.nullable(),
  locationId: idSchema.nullable().default(null),
  corrects: correctedEntrySchema.nullable().default(null),
  recordedAt: z.iso.datetime({ offset: true }),
});

export type StockMovementRecordedPayload = z.output<typeof stockMovementRecordedPayloadSchema>;
