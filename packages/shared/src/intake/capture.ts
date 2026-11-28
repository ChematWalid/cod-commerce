import { z } from 'zod';
import { FBP_MAX_LENGTH } from '../storefront/checkout-constants';
import { PATH_MAX } from './constants';
import { attributionSchema, draftLinesSchema, orderClientSchema } from './order-draft';

/** A storefront path as a visitor sees it. */
const pathSchema = z.string().min(1).max(PATH_MAX);

/**
 * `POST /store/abandoned-checkouts`: a form that has a valid name, phone, wilaya and commune but was not submitted
 * (D3422). It carries items only, never client totals; the phone comes out in E.164.
 */
export const abandonedCheckoutBodySchema = z.object({
  deviceId: z.uuid(),
  fbp: z.string().max(FBP_MAX_LENGTH).optional(),
  stopdesk: z.boolean(),
  orderClient: orderClientSchema.omit({ note: true }),
  orderItems: draftLinesSchema,
});

/** A parsed abandoned checkout body. */
export type AbandonedCheckoutBody = z.output<typeof abandonedCheckoutBodySchema>;

/** The answer to an abandoned checkout: the row upserted. */
export const abandonedCheckoutAnsweredSchema = z.object({ id: z.string().min(1), status: z.literal('abandoned') });

/** An abandoned checkout answer. */
export type AbandonedCheckoutAnswered = z.output<typeof abandonedCheckoutAnsweredSchema>;

/** `POST /store/visitors/track`: one page view of a device, with where it came from. */
export const visitorTrackBodySchema = z.object({
  deviceId: z.uuid(),
  path: pathSchema,
  referrer: attributionSchema.shape.referrer,
  attribution: attributionSchema.optional(),
});

/** A parsed visitor event. */
export type VisitorTrackBody = z.output<typeof visitorTrackBodySchema>;

/** `POST /store/live/beacon`: a device is still on the store, for the live visitor count (D3423). */
export const liveBeaconBodySchema = z.object({ deviceId: z.uuid(), path: pathSchema });

/** A parsed live beacon. */
export type LiveBeaconBody = z.output<typeof liveBeaconBodySchema>;
