import { z } from 'zod';
import { QuoteDiscountsInvalidError } from './errors';
import type { QuotedDiscount } from './order-build';

/** The stored shape the promotion reads: a JSON list whose items carry at least a whole, non-negative `amount`. */
const storedDiscountsSchema = z.array(z.looseObject({ amount: z.number().int().min(0) }));

/**
 * The text an order stores in its `quoteDiscounts` custom field: the quote's order discounts `d[]` as JSON (ADR 0004;
 * Vendure has no json custom field type), or null for none.
 */
export function serializeQuoteDiscounts(discounts: readonly QuotedDiscount[]): string | null {
  return discounts.length === 0 ? null : JSON.stringify(discounts);
}

function parseStored(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    // The parse failure is the refusal below; the text itself is never echoed.
    return undefined;
  }
}

/**
 * The order-level adjustment of the "Quote discounts" promotion: minus the sum of the stored discounts, or 0 when the
 * order carries none.
 *
 * @throws {@link QuoteDiscountsInvalidError} when the stored value is not a list of whole, non-negative amounts, so a
 *   broken field fails the order instead of pricing it without its discounts.
 */
export function quoteDiscountAdjustment(raw: string | null | undefined): number {
  if (raw === undefined || raw === null || raw === '') return 0;
  const parsed = storedDiscountsSchema.safeParse(parseStored(raw));
  if (!parsed.success) throw new QuoteDiscountsInvalidError();
  const total = parsed.data.reduce((sum, discount) => sum + discount.amount, 0);
  // Never -0: Vendure compares and stores the adjustment as an integer.
  return total === 0 ? 0 : -total;
}
