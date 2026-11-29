import { LanguageCode, PromotionCondition, PromotionOrderAction } from '@vendure/core';
import { QUOTE_DISCOUNTS_ACTION_CODE, QUOTE_DISCOUNTS_CONDITION_CODE } from '../../domain/constants';
import { quoteDiscountAdjustment } from '../../domain/quote-discounts';

/*
 * The "Quote discounts" promotion of each store channel (ADR 0004): the quote's order-level discounts `d[]` become one
 * Vendure discount, which Vendure prorates over the lines. Offers are not Vendure promotions; this is the only one.
 */

/** Holds when the order carries quote discounts; a promotion needs a condition. */
export const hasQuoteDiscountsCondition = new PromotionCondition({
  code: QUOTE_DISCOUNTS_CONDITION_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'The order carries quote discounts' }],
  args: {},
  check: (_ctx, order) => quoteDiscountAdjustment(order.customFields.quoteDiscounts) !== 0,
});

/** Takes the sum of the quote discounts off the order. */
export const quoteDiscountsAction = new PromotionOrderAction({
  code: QUOTE_DISCOUNTS_ACTION_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'Apply the discounts the quote signed' }],
  args: {},
  conditions: [hasQuoteDiscountsCondition],
  execute: (_ctx, order) => quoteDiscountAdjustment(order.customFields.quoteDiscounts),
});
