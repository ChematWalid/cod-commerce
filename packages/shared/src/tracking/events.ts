import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { TRACKING_STATUSES } from '../statuses/tracking-statuses';

const instant = z.iso.datetime({ offset: true });
const status = z.enum(TRACKING_STATUSES);
const order = { orderId: coreIdSchema, codOrderId: idSchema, storeId: idSchema };

/** The payload of a `parcel.status-changed` outbox event: ids and stages, no buyer value. */
export const parcelStatusChangedPayloadSchema = z.strictObject({
  ...order,
  parcelId: idSchema,
  from: status,
  to: status,
  at: instant,
  source: z.enum(['carrier', 'staff', 'system']),
});

/** The payload of `order.delivered` and `order.returned`. */
export const orderOutcomePayloadSchema = z.strictObject({ ...order, at: instant });

/** A `parcel.status-changed` payload. */
export type ParcelStatusChangedPayload = z.output<typeof parcelStatusChangedPayloadSchema>;
/** An `order.delivered` or `order.returned` payload. */
export type OrderOutcomePayload = z.output<typeof orderOutcomePayloadSchema>;
