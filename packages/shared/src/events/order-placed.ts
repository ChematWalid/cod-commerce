import { z } from 'zod';
import { MONEY_MAX_DZD } from '../catalog/money';
import { idSchema, coreIdSchema } from '../ids/id-schema';
import { ORDER_CHANNELS, QUOTE_HASH_PATTERN } from '../intake/constants';
import { ORDER_NUMBER_DIGITS } from '../tenancy/order-number';

/** A displayed order number: `#` and at least {@link ORDER_NUMBER_DIGITS} digits. */
const ORDER_NUMBER_PATTERN = new RegExp(`^#\\d{${String(ORDER_NUMBER_DIGITS)},}$`);

/**
 * The payload of an `order.placed` outbox event (`DOMAIN_EVENT_NAMES.OrderPlaced`): flat scalars only, so it passes
 * `validateOutboxPayload`. `orderId` is the Vendure order id, `storeId` the store, `total` whole DZD, and `quoteHash`
 * the dedupe key (D3405, D3409), null for an order a merchant placed without a quote token (D4108). Consumers read the
 * order under their own tenant scope.
 */
export const orderPlacedPayloadSchema = z.strictObject({
  orderId: coreIdSchema,
  orderNumber: z.string().regex(ORDER_NUMBER_PATTERN),
  storeId: idSchema,
  total: z.number().int().min(0).max(MONEY_MAX_DZD),
  itemCount: z.number().int().positive(),
  channel: z.enum(ORDER_CHANNELS),
  quoteHash: z.string().regex(QUOTE_HASH_PATTERN).nullable(),
});

/** An `order.placed` payload; see {@link orderPlacedPayloadSchema}. */
export type OrderPlacedPayload = z.output<typeof orderPlacedPayloadSchema>;
