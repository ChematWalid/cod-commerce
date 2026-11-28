import {
  BUYER_HISTORY_REGISTRAR,
  type BuyerHistory,
  type BuyerHistoryRegistrar,
  type BuyerRef,
  type OperationContext as OffersOperationContext,
  OFFER_USAGE_REGISTRAR,
  type OfferUsageCounts,
  type OfferUsageRegistrar,
  type StoreScope as OffersStoreScope,
} from '@cod/plugin-offers';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { CodOrderHistoryRepository } from './cod-order-history.repository';

/**
 * The `cod_order` buyer history on the offers' `BUYER_HISTORY_REGISTRAR` and `OFFER_USAGE_REGISTRAR` (D2418, D3416),
 * registered on bootstrap (the plugin imports `OffersPlugin`). The offers' registries take one source each and refuse
 * a second, so the server has exactly this one; the offers and storefront-api test apps, which do not load the intake,
 * keep their stand-ins. The offers' buyer phone is already E.164 (the quote request's phone schema), as `cod_order` stores it.
 */
@Injectable()
export class OffersBuyerHistoryAdapter implements BuyerHistory, OfferUsageCounts, OnApplicationBootstrap {
  constructor(
    private readonly history: CodOrderHistoryRepository,
    @Inject(BUYER_HISTORY_REGISTRAR) private readonly buyers: BuyerHistoryRegistrar,
    @Inject(OFFER_USAGE_REGISTRAR) private readonly usage: OfferUsageRegistrar,
  ) {}

  onApplicationBootstrap(): void {
    this.buyers.register(this);
    this.usage.register(this);
  }

  orderCountOf(ctx: OffersOperationContext, scope: OffersStoreScope, buyer: BuyerRef): Promise<number> {
    return this.history.orderCountOf(asOperationContext(ctx), scope, buyer.phone);
  }

  perBuyer(
    ctx: OffersOperationContext,
    scope: OffersStoreScope,
    offerIds: readonly string[],
    buyer: BuyerRef,
  ): Promise<ReadonlyMap<string, number>> {
    return this.history.perBuyerUses(asOperationContext(ctx), scope, offerIds, buyer.phone);
  }
}
