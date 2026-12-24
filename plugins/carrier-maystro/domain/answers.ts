import { carrierIdSchema } from '@cod/shared';
import { z } from 'zod';

/** `GET shared/wilayas/`: pairs of the wilaya's number and name. */
export const wilayaList = z.array(z.tuple([z.number().int(), z.string()]));

/** `GET shared/communes/?wilaya=`. */
export const communeList = z.array(
  z.object({ id: z.number().int(), wilaya: z.number().int(), name: z.string().min(1) }),
);

/** `GET stores/delivery_price/`. */
export const deliveryPrice = z.object({ delivery_price: z.number() });

/** The examples write the order number as text, but no page states its type, and a query names it an integer. */
const orderNumber = z.union([z.string(), z.number().int().transform(String)]).pipe(carrierIdSchema);

/**
 * `POST stores/orders/`. Only the id is required: the order is made, and nothing could find it again. Without a number
 * to show, the id is it. Its `product_price` is without the delivery, so it is never compared with ours.
 */
export const createdOrder = z
  .object({ id: carrierIdSchema, display_id: orderNumber.nullish().catch(null) })
  .transform(({ id, display_id: number }) => ({ id, trackingNumber: number ?? id }));

/** `POST stores/product/`. */
export const createdProduct = z.object({ id: carrierIdSchema });

/** `GET stores/product`, read for the store its products are in. */
export const productPage = z.object({ list: z.object({ results: z.array(z.object({ store: z.guid() })) }) });

/** `PATCH shared/status/{id}/`. */
export const statusChange = z.object({ new_status: z.number().int(), old_status: z.number().int().nullish() });

/** `GET stores/history_order/{id}`. */
export const orderHistory = z.array(
  z.object({ status: z.number().int(), created_at: z.iso.datetime({ offset: true }) }),
);
/** The changes of one order, in no promised order. */
export type OrderHistory = z.output<typeof orderHistory>;
