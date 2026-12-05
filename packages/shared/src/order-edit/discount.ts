import { z } from 'zod';
import { MONEY_MAX_DZD } from '../catalog/money';

/** Longest note on a manual discount. */
export const MANUAL_DISCOUNT_NOTE_MAX = 200;

/** `POST /orders/:id/discounts` (D4303): a whole positive amount in DZD and why. */
export const manualDiscountInputSchema = z.strictObject({
  amount: z.number().int().min(1).max(MONEY_MAX_DZD),
  note: z.string().trim().min(1).max(MANUAL_DISCOUNT_NOTE_MAX),
});

/** A parsed {@link manualDiscountInputSchema} body. */
export type ManualDiscountInput = z.output<typeof manualDiscountInputSchema>;

/** One manual discount row of an order; `actorId` is the administrator who added it. */
export interface ManualDiscount {
  id: string;
  amount: number;
  note: string;
  actorId: string;
  createdAt: Date;
}
