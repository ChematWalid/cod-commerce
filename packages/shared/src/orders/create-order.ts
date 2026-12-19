import { z } from 'zod';
import { moneySchema } from '../catalog/money';
import { isSnowflake } from '../ids/snowflake';
import { duplicateOrderRequestSchema } from './duplicate-order';

/**
 * `POST /orders/quote`: a merchant's order priced before it is placed (the create form's live total). `storeId` is
 * the dashboard's active store; the server refuses any other (403).
 */
export const orderQuoteRequestSchema = duplicateOrderRequestSchema.extend({
  storeId: z.string().refine(isSnowflake),
});

/**
 * `POST /orders`: a merchant's new order (D4110, D4301): placed at the server's calculated total, never a sent price;
 * `expectedTotal` is the total the agent saw, and another total today refuses the order (409).
 */
export const createOrderRequestSchema = orderQuoteRequestSchema.extend({ expectedTotal: moneySchema });

/** A parsed {@link orderQuoteRequestSchema} body. */
export type OrderQuoteRequest = z.output<typeof orderQuoteRequestSchema>;
/** A parsed {@link createOrderRequestSchema} body. */
export type CreateOrderRequest = z.output<typeof createOrderRequestSchema>;
