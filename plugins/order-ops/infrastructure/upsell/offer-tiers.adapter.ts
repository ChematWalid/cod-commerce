import { asOperationContext, OfferAdminService, type OfferRecord } from '@cod/plugin-offers';
import { freeDeliveryConfigSchema, OFFER_PAGE_MAX, quantityConfigSchema, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { QuantityTierSource } from '../../application/upsell/ports';
import type { QuantityBreaks } from '../../domain/upsell/candidates';
import { storeScopeOf } from '../edit/pricing-repricer.adapter';
import { OrderStoreChannels } from '../order-store-channels';

/** The tier quantities of a quantity offer; a live offer's config passed its schema at publish, so a misfit throws. */
const tiersOf = (offer: OfferRecord): number[] =>
  quantityConfigSchema.parse(offer.config).tiers.map((tier) => tier.quantity);

/** The piece count a free-delivery offer waives from; none for an amount threshold or no threshold. */
function piecesOf(offer: OfferRecord): number[] {
  const { threshold } = freeDeliveryConfigSchema.parse(offer.config);
  // shortcut: an amount threshold maps to no quantity, so it gives no row; derive one from the unit price if asked.
  return threshold.type === 'pieces' ? [threshold.min] : [];
}

/**
 * {@link QuantityTierSource} over the offers' admin list (the only `OfferAdminService` import of order-ops), on the
 * order's store channel: the active quantity offers targeting the product or one of its variants, and the store's
 * active free-delivery offers. Only the quantities are read; every price comes from the engine (D4304).
 */
@Injectable()
export class OfferQuantityTiers implements QuantityTierSource {
  constructor(
    private readonly offers: OfferAdminService,
    private readonly stores: OrderStoreChannels,
  ) {}

  async breaksOf(scope: TenantScope, storeId: string, productId: string): Promise<QuantityBreaks> {
    const ctx = asOperationContext(await this.stores.onStore(scope, storeId));
    const store = storeScopeOf(scope, storeId);
    // shortcut: reads the newest OFFER_PAGE_MAX offers of each kind; page through if a store ever runs more at once.
    const page = { status: 'active', take: OFFER_PAGE_MAX } as const;
    const quantity = await this.offers.list(ctx, store, { ...page, kind: 'quantity', productId });
    const delivery = await this.offers.list(ctx, store, { ...page, kind: 'free_delivery' });
    return { tiers: quantity.items.flatMap(tiersOf), freeDeliveryAt: delivery.items.flatMap(piecesOf) };
  }
}
