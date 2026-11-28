import { LanguageCode, ShippingCalculator } from '@vendure/core';
import { QUOTE_SHIPPING_CALCULATOR_CODE } from '../../domain/constants';

/** No tax on delivery: the platform's zero-tax zone (ADR 0004). */
const ZERO_TAX_RATE = 0;

/**
 * Charges the shipping the quote signed (`sh`: base + overweight − waived, 0 for free delivery), stored on the order
 * as `quotedShipping` (ADR 0004). An order without it ships at 0; the total check catches a missing value at intake.
 */
export const quoteShippingCalculator = new ShippingCalculator({
  code: QUOTE_SHIPPING_CALCULATOR_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'The shipping price the quote signed' }],
  args: {},
  calculate: (_ctx, order) => ({
    price: order.customFields.quotedShipping ?? 0,
    priceIncludesTax: true,
    taxRate: ZERO_TAX_RATE,
  }),
});
