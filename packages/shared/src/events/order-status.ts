import { z } from 'zod';
import { idSchema, coreIdSchema } from '../ids/id-schema';
import { COD_ORDER_STATES } from '../orders/status-map';

/** Who moved an order: a staff member, the platform itself (a task, intake), or a carrier update. */
export const ORDER_ACTOR_KINDS = ['staff', 'system', 'carrier'] as const;

const instant = z.iso.datetime({ offset: true });
const state = z.enum(COD_ORDER_STATES);

/**
 * The payload of an `order.status_changed` outbox event (`DOMAIN_EVENT_NAMES.OrderStatusChanged`, D4104): flat
 * scalars, so it passes `validateOutboxPayload`. `orderId` is the Vendure order, `codOrderId` the public id.
 */
export const orderStatusChangedPayloadSchema = z.strictObject({
  orderId: coreIdSchema,
  codOrderId: idSchema,
  storeId: idSchema,
  from: state,
  to: state,
  at: instant,
  actorKind: z.enum(ORDER_ACTOR_KINDS),
});

/** The payload of an `order.confirmed` outbox event (`DOMAIN_EVENT_NAMES.OrderConfirmed`): first confirm only. */
export const orderConfirmedPayloadSchema = z.strictObject({
  orderId: coreIdSchema,
  codOrderId: idSchema,
  storeId: idSchema,
  confirmedAt: instant,
});

/** The payload of a `device.trusted` outbox event: an order without a device id cannot be trusted, so none is null. */
export const deviceTrustedPayloadSchema = z.strictObject({
  codOrderId: idSchema,
  storeId: idSchema,
  deviceId: z.uuid(),
});

/** One of the {@link ORDER_ACTOR_KINDS}. */
export type OrderActorKind = (typeof ORDER_ACTOR_KINDS)[number];
/** An `order.status_changed` payload; see {@link orderStatusChangedPayloadSchema}. */
export type OrderStatusChangedPayload = z.output<typeof orderStatusChangedPayloadSchema>;
/** An `order.confirmed` payload; see {@link orderConfirmedPayloadSchema}. */
export type OrderConfirmedPayload = z.output<typeof orderConfirmedPayloadSchema>;
/** A `device.trusted` payload; see {@link deviceTrustedPayloadSchema}. */
export type DeviceTrustedPayload = z.output<typeof deviceTrustedPayloadSchema>;
