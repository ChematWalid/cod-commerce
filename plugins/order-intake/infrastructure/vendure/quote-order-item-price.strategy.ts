import type {
  OrderItemPriceCalculationStrategy,
  PriceCalculationResult,
  ProductVariant,
  RequestContext,
} from '@vendure/core';

/** The order line custom fields the strategy reads; Vendure types them as an open record. */
interface QuotedLineFields {
  readonly quotedUnitPrice?: unknown;
}

/**
 * Prices a line at the unit price the quote token signed (ADR 0004): `quotedUnitPrice`, tax included (the zero-tax
 * zone). A line without one (made in the dashboard) keeps the variant's list price. Vendure calls the 5-argument form
 * (the order and quantity are not read here); the 9 100 DZD replay test pins it.
 */
export class QuoteOrderItemPriceCalculationStrategy implements OrderItemPriceCalculationStrategy {
  calculateUnitPrice(
    _ctx: RequestContext,
    productVariant: ProductVariant,
    orderLineCustomFields: QuotedLineFields,
  ): PriceCalculationResult {
    const quoted = orderLineCustomFields.quotedUnitPrice;
    if (typeof quoted === 'number') return { price: quoted, priceIncludesTax: true };
    return { price: productVariant.listPrice, priceIncludesTax: productVariant.listPriceIncludesTax };
  }
}
