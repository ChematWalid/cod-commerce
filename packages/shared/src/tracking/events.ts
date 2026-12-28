import { z } from 'zod';
import { coreIdSchema, idSchema } from '../ids/id-schema';
import { TRACKING_STATUSES } from '../statuses/tracking-statuses';
import { CORRECTED_PARCEL_ENDS, PARCEL_ENDS, PARCEL_EVENT_SOURCES } from './parcel-event';

const instant = z.iso.datetime({ offset: true });
const status = z.enum(TRACKING_STATUSES);
const order = { orderId: coreIdSchema, codOrderId: idSchema, storeId: idSchema };

/** The payload of a `parcel.status_changed` outbox event; `endId` names the end, null for a stage that is none. */
export const parcelStatusChangedPayloadSchema = z.object({
  ...order,
  parcelId: idSchema,
  from: status,
  to: status,
  at: instant,
  source: z.enum(PARCEL_EVENT_SOURCES),
  endId: idSchema.nullable().default(null),
});

/**
 * The payload of `parcel.end_corrected`: the end `endId` is void. When `to` is an end, that one follows as its own
 * `parcel.status_changed`; events may arrive in any order, so dedupe on `endId` per topic.
 */
export const parcelEndCorrectedPayloadSchema = z.object({
  endId: idSchema,
  parcelId: idSchema,
  ...order,
  carrierAccountId: idSchema,
  from: z.enum(PARCEL_ENDS),
  to: z.enum(CORRECTED_PARCEL_ENDS),
  source: z.enum(PARCEL_EVENT_SOURCES),
  endedAt: instant,
  recordedAt: instant,
});

/** The payload of `order.delivered` and `order.returned`. */
export const orderOutcomePayloadSchema = z.object({ ...order, at: instant });

/** A `parcel.status_changed` payload. */
export type ParcelStatusChangedPayload = z.output<typeof parcelStatusChangedPayloadSchema>;
export type ParcelEndCorrectedPayload = z.output<typeof parcelEndCorrectedPayloadSchema>;
export type ParcelEndCorrectedInput = z.input<typeof parcelEndCorrectedPayloadSchema>;
/** What a publisher hands the schema. */
export type ParcelStatusChangedInput = Required<z.input<typeof parcelStatusChangedPayloadSchema>>;
/** An `order.delivered` or `order.returned` payload. */
export type OrderOutcomePayload = z.output<typeof orderOutcomePayloadSchema>;
