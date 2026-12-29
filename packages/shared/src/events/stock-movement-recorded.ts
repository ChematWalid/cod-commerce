import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { STOCK_ITEM_NAME_MAX } from '../inventory/limits';
import { STOCK_REASONS } from '../inventory/reasons';

/** One `stock.movement_recorded` event per movement; `unitCost` is in whole DZD. */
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
  recordedAt: z.iso.datetime({ offset: true }),
});

export type StockMovementRecordedPayload = z.output<typeof stockMovementRecordedPayloadSchema>;
