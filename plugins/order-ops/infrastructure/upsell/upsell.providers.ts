import type { Provider } from '@nestjs/common';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { OfferOptionsService } from '../../application/upsell/offer-options.service';
import { OfferQuantityTiers } from './offer-tiers.adapter';

/** What the upsell use case is built over, in `inject` order. */
type UpsellDeps = [OfferQuantityTiers, OrderEditService, OrderFlowSignals];

/** The agent upsell over the edit's own adapters and preview (D4304); those come from EDIT_PROVIDERS. */
export const UPSELL_PROVIDERS: Provider[] = [
  OfferQuantityTiers,
  {
    provide: OfferOptionsService,
    useFactory: (...[tiers, edits, signals]: UpsellDeps) => new OfferOptionsService({ tiers, edits, signals }),
    inject: [OfferQuantityTiers, OrderEditService, ORDER_OPS_SIGNALS],
  },
];
