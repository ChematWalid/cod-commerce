import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { dashboardOrderClientSchema } from '../orders/duplicate-order';
import type { OrderEditPreview } from './edit';

const client = dashboardOrderClientSchema.shape;

/**
 * `PATCH /orders/:id/contact`: the buyer's name, phone and address; the cart, delivery and note stay the order's own.
 * An omitted `address` keeps the stored one, `null` clears it. `expectedTotal` defaults to the stored total: a new
 * phone may re-price a pending order (buyer offers, D2442).
 */
export const orderContactInputSchema = z.strictObject({
  name: client.name,
  phone: client.phone,
  address: client.address,
  expectedTotal: moneySchema.optional(),
});

/** A parsed {@link orderContactInputSchema} body. */
export type OrderContactInput = z.output<typeof orderContactInputSchema>;

/** What a contact edit did; `carrierNotified` stays false until P5 tells the carrier of a dispatched parcel. */
export interface OrderContactEdit extends OrderEditPreview {
  carrierNotified: boolean;
}
