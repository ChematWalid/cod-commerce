import { z } from 'zod';
import { MONEY_MAX_DZD, moneySchema } from '../catalog/money';

/** Longest note on a manual discount. */
export const MANUAL_DISCOUNT_NOTE_MAX = 200;

/**
 * `POST /orders/:id/discounts` (D4303): a whole positive amount in DZD, why, and the order total the agent saw, so a
 * retry or a second click on a stale page is refused instead of taking the amount off twice (D4301).
 */
export const manualDiscountInputSchema = z.strictObject({
  amount: z.number().int().min(1).max(MONEY_MAX_DZD),
  note: z.string().trim().min(1).max(MANUAL_DISCOUNT_NOTE_MAX),
  expectedTotal: moneySchema,
});

/** A parsed {@link manualDiscountInputSchema} body. */
export type ManualDiscountInput = z.output<typeof manualDiscountInputSchema>;

/** `DELETE /orders/:id/discounts/:discountId?expectedTotal=` (D4303): the order total the agent saw (D4301). */
export const manualDiscountRemoveInputSchema = z.strictObject({
  expectedTotal: z.coerce.number().pipe(moneySchema),
});

/** A parsed {@link manualDiscountRemoveInputSchema} query. */
export type ManualDiscountRemoveInput = z.output<typeof manualDiscountRemoveInputSchema>;

/** One manual discount row of an order; `actorId` is the administrator who added it. */
export interface ManualDiscount {
  id: string;
  amount: number;
  note: string;
  actorId: string;
  createdAt: Date;
}
