import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';

/** The payload of an `order.dispatched` outbox event: ids, the system and the tracking number, no buyer value. */
export const orderDispatchedPayloadSchema = z.strictObject({
  codOrderId: idSchema,
  orderId: coreIdSchema,
  storeId: idSchema,
  parcelId: idSchema,
  carrierAccountId: idSchema,
  system: z.string().min(1),
  trackingNumber: z.string().min(1),
  dispatchedAt: z.iso.datetime({ offset: true }),
});

/** An `order.dispatched` payload; see {@link orderDispatchedPayloadSchema}. */
export type OrderDispatchedPayload = z.output<typeof orderDispatchedPayloadSchema>;
