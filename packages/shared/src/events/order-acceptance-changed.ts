import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';

/** `order.acceptance_changed`: what the buyer kept, or paid on a parcel that came back, changed; `acceptanceId` null: nothing stands. */
export const orderAcceptanceChangedPayloadSchema = z.object({
  changeId: idSchema,
  codOrderId: idSchema,
  orderId: coreIdSchema,
  storeId: idSchema,
  acceptanceId: idSchema.nullable(),
  recordedAt: z.iso.datetime({ offset: true }),
});
export type OrderAcceptanceChangedPayload = z.output<typeof orderAcceptanceChangedPayloadSchema>;
