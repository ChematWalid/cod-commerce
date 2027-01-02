import {
  asOperationContext,
  OfferUsageService,
  orderUsageOf,
  PricingService,
  type StoreScope,
} from '@cod/plugin-offers';
import { type TenantScope, toBusinessId, toStoreId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { HeldOffer, OrderRepricer, RepricedEdit, RepriceRequest } from '../../application/edit/ports';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import { OrderStoreChannels } from '../order-store-channels';

/** The offers' scope of the business's store `storeId`. */
export const storeScopeOf = (scope: TenantScope, storeId: string): StoreScope => ({
  businessId: toBusinessId(scope.businessId),
  storeId: toStoreId(storeId),
});

/**
 * {@link OrderRepricer} over the offers engine (ADR 0004, D2427), on the order's store channel: the order's own uses
 * (`orderUsageOf` its stored `appliedOffers` and `buyerOrdersBefore`, never a request's) are given back before both
 * carts are priced, and moved from the held set to the edited one when the edit is saved.
 */
@Injectable()
export class PricingRepricer implements OrderRepricer {
  constructor(
    private readonly pricing: PricingService,
    private readonly usage: OfferUsageService,
    private readonly stores: OrderStoreChannels,
  ) {}

  async reprice(scope: TenantScope, storeId: string, request: RepriceRequest): Promise<RepricedEdit> {
    const ctx = asOperationContext(await this.stores.onStore(scope, storeId));
    const { current, next, storedTotal, appliedOffers, buyerOrdersBefore, acceptedContents, held, agreedDelivery } =
      request;
    const orderUsage = orderUsageOf(appliedOffers, buyerOrdersBefore);
    const change = await this.pricing.repriceOrderForScope(ctx, storeScopeOf(scope, storeId), {
      current,
      next,
      storedTotal,
      orderUsage,
      acceptedContents,
      held,
      agreedDelivery,
    });
    if (!change.available) return { available: false, lineProblems: change.lineProblems };
    const { quoteDiscounts, appliedOffers: taken, buyerOrdersBefore: ordersBefore } = change.orderFields;
    return {
      available: true,
      before: change.drift === null ? null : change.before,
      after: change.after,
      hasDeliveryPrice: change.hasDeliveryPrice,
      quoteDiscounts,
      appliedOffers: taken,
      buyerOrdersBefore: ordersBefore,
    };
  }

  async moveUses(
    scope: TenantScope,
    storeId: string,
    held: readonly HeldOffer[],
    taken: readonly HeldOffer[],
  ): Promise<void> {
    const ctx = asOperationContext(await this.stores.onStore(scope, storeId));
    const store = storeScopeOf(scope, storeId);
    const refused = await this.usage.moveOrderUses(ctx, store, orderUsageOf(held), orderUsageOf(taken));
    if (refused.refusedOfferIds.length > 0 || refused.refusedCodes.length > 0) {
      throw new OrderEditRefusedError(C.ORDER_CHANGED);
    }
  }

  async lockUses(scope: TenantScope, storeId: string, held: readonly HeldOffer[]): Promise<void> {
    const ctx = asOperationContext(await this.stores.onStore(scope, storeId));
    await this.usage.lockOrderCounters(ctx, storeScopeOf(scope, storeId), orderUsageOf(held));
  }
}
