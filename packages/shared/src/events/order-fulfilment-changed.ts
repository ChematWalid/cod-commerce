import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';

/** `order.fulfilment_changed`: an order's goods left the shelf or came back to it. */
export const orderFulfilmentChangedPayloadSchema = z.strictObject({
  orderId: coreIdSchema,
  codOrderId: idSchema,
  storeId: idSchema,
  fulfilmentId: coreIdSchema,
  to: z.enum(['left', 'back']),
  at: z.iso.datetime({ offset: true }),
});

export type OrderFulfilmentChangedPayload = z.output<typeof orderFulfilmentChangedPayloadSchema>;
