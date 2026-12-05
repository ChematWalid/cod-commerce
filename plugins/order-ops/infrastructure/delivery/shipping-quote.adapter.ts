import { asOperationContext, ShippingQuoteService } from '@cod/plugin-delivery-pricing';
import type { OrderShippingQuote, OrderShippingQuoteQuery, StoreId, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { DeliveryQuotes, ParcelItem } from '../../application/delivery/delivery-options.service';
import { OrderStoreChannels } from '../order-store-channels';

/**
 * {@link DeliveryQuotes} over P3.S1's `ShippingQuoteService` (D3125), the only delivery-pricing import of order-ops, on
 * the order's store channel in the caller's transaction. The request is built field by field and `waive` is never set.
 */
@Injectable()
export class DeliveryPricingQuotes implements DeliveryQuotes {
  constructor(
    private readonly quotes: ShippingQuoteService,
    private readonly stores: OrderStoreChannels,
  ) {}

  async quote(
    scope: TenantScope,
    storeId: string,
    { provinceCode, townOns, stopdesk, items }: OrderShippingQuoteQuery & { readonly items: readonly ParcelItem[] },
  ): Promise<OrderShippingQuote> {
    const ctx = await this.stores.onStore(scope, storeId);
    const place = townOns === undefined ? { provinceCode, stopdesk } : { provinceCode, townOns, stopdesk };
    const quote = await this.quotes.quote(
      asOperationContext(ctx),
      { businessId: scope.businessId, storeId: storeId as StoreId },
      { ...place, items },
    );
    return { price: quote.totalFee, source: quote.source, resolved: quote.resolved };
  }
}
