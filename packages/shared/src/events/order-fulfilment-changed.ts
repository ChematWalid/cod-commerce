import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';

/**
 * The payload of an `order.fulfilment_changed` outbox event: an order's goods left the shelf or came back to it,
 * which no order status need show. Ids only.
 */
export const orderFulfilmentChangedPayloadSchema = z.strictObject({
  orderId: coreIdSchema,
  codOrderId: idSchema,
  storeId: idSchema,
  fulfilmentId: coreIdSchema,
  to: z.enum(['left', 'back']),
  at: z.iso.datetime({ offset: true }),
});

/** An `order.fulfilment_changed` payload. */
export type OrderFulfilmentChangedPayload = z.output<typeof orderFulfilmentChangedPayloadSchema>;
