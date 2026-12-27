import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { STOCK_ITEM_NAME_MAX } from '../inventory/limits';
import { STOCK_REASONS } from '../inventory/reasons';

/**
 * The payload of a `stock.movement_recorded` outbox event, one per movement (D6123): ids, quantities and the item's
 * name, so a ledger line needs no second read.
 */
export const stockMovementRecordedPayloadSchema = z.strictObject({
  movementId: idSchema,
  storeId: idSchema,
  itemType: z.enum(['variant', 'package']),
  itemId: z.string().regex(/^\d{1,19}$/),
  itemName: z.string().max(STOCK_ITEM_NAME_MAX),
  productId: coreIdSchema.nullable(),
  bucket: z.enum(['shelf', 'damaged', 'carrier']),
  direction: z.enum(['in', 'out', 'none']),
  quantity: z.int().min(0),
  /** Whole DZD (ADR 0004). */
  unitCost: z.int().min(0).nullable(),
  reason: z.enum(STOCK_REASONS),
  codOrderId: idSchema.nullable(),
  parcelId: idSchema.nullable(),
  returnId: idSchema.nullable(),
  recordedAt: z.iso.datetime({ offset: true }),
});

/** A `stock.movement_recorded` payload. */
export type StockMovementRecordedPayload = z.output<typeof stockMovementRecordedPayloadSchema>;
