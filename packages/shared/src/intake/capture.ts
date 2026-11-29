import { z } from 'zod';
import { FBP_MAX_LENGTH } from '../storefront/checkout-constants';
import { COMMUNE_ONS_MAX, PATH_MAX } from './constants';
import { attributionSchema, draftLinesSchema, optionalAttributionSchema, orderClientSchema } from './order-draft';
import { safeIntakeText } from './safe-text';

/** A storefront path as a visitor sees it. */
const pathSchema = safeIntakeText(PATH_MAX).min(1);

/** The buyer block of an abandoned checkout: the draft's without the note, its commune within the stored range. */
const abandonedClientSchema = orderClientSchema
  .omit({ note: true })
  .refine((client) => Number(client.townOns) <= COMMUNE_ONS_MAX, { path: ['townOns'] });

/**
 * `POST /store/abandoned-checkouts`: a form that has a valid name, phone, wilaya and commune but was not submitted
 * (D3422). It carries items only, never client totals; the phone comes out in E.164.
 */
export const abandonedCheckoutBodySchema = z.object({
  deviceId: z.uuid(),
  fbp: safeIntakeText(FBP_MAX_LENGTH).optional(),
  stopdesk: z.boolean(),
  orderClient: abandonedClientSchema,
  orderItems: draftLinesSchema,
});

/** An abandoned checkout body as a client writes it. */
export type AbandonedCheckoutBodyInput = z.input<typeof abandonedCheckoutBodySchema>;
/** A parsed abandoned checkout body. */
export type AbandonedCheckoutBody = z.output<typeof abandonedCheckoutBodySchema>;

/**
 * The answer to an abandoned checkout (`200`): always `abandoned`, with no row id, so a caller who guesses a device and
 * phone never learns whether that buyer ordered (a converted row stays converted, D3466).
 */
export const abandonedCheckoutAnsweredSchema = z.object({ status: z.literal('abandoned') });

/** An abandoned checkout answer. */
export type AbandonedCheckoutAnswered = z.output<typeof abandonedCheckoutAnsweredSchema>;

/** `POST /store/visitors/track`: one page view of a device, with where it came from; bad attribution never drops it. */
export const visitorTrackBodySchema = z.object({
  deviceId: z.uuid(),
  path: pathSchema,
  referrer: attributionSchema.shape.referrer,
  attribution: optionalAttributionSchema,
});

/** A parsed visitor event. */
export type VisitorTrackBody = z.output<typeof visitorTrackBodySchema>;

/** `POST /store/live/beacon`: a device is still on the store, for the live visitor count (D3423). */
export const liveBeaconBodySchema = z.object({ deviceId: z.uuid(), path: pathSchema });

/** A parsed live beacon. */
export type LiveBeaconBody = z.output<typeof liveBeaconBodySchema>;
