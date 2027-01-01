import { MAX_ORDER_UNITS } from '@cod/shared';
import { configureDefaultOrderProcess, type RuntimeVendureConfig } from '@vendure/core';
import { codOrderProcess } from './cod-order-process';
import { CodOrderPlacedStrategy } from './cod-order-placed.strategy';
import { codPaymentEligibility } from './cod-payment-eligibility';
import { codPaymentHandler } from './cod-payment.handler';
import { addOrderCustomFields } from './order-custom-fields';
import { hasQuoteDiscountsCondition, quoteDiscountsAction } from './quote-discounts.promotion';
import { QuoteOrderItemPriceCalculationStrategy } from './quote-order-item-price.strategy';
import { quoteShippingCalculator } from './quote-shipping.calculator';

/**
 * The ADR 0004/0009 order mechanics in Vendure's configuration (D3406): quote-driven line prices, shipping and
 * discounts, the COD payment and its eligibility, the minimal COD order process and when an order counts as placed.
 * Cancelling a pending order needs no per-item cancellation first (COD orders are cancelled whole).
 */
export function configureOrderMechanics(config: RuntimeVendureConfig): RuntimeVendureConfig {
  const { orderOptions, paymentOptions, shippingOptions, promotionOptions } = config;
  orderOptions.process = [configureDefaultOrderProcess({ checkAllItemsBeforeCancel: false }), codOrderProcess];
  orderOptions.orderItemPriceCalculationStrategy = new QuoteOrderItemPriceCalculationStrategy();
  orderOptions.orderPlacedStrategy = new CodOrderPlacedStrategy();
  orderOptions.orderItemsLimit = MAX_ORDER_UNITS;
  orderOptions.orderLineItemsLimit = MAX_ORDER_UNITS;
  paymentOptions.paymentMethodHandlers.push(codPaymentHandler);
  paymentOptions.paymentMethodEligibilityCheckers = [
    ...(paymentOptions.paymentMethodEligibilityCheckers ?? []),
    codPaymentEligibility,
  ];
  shippingOptions.shippingCalculators.push(quoteShippingCalculator);
  promotionOptions.promotionConditions.push(hasQuoteDiscountsCondition);
  promotionOptions.promotionActions.push(quoteDiscountsAction);
  addOrderCustomFields(config);
  return config;
}
