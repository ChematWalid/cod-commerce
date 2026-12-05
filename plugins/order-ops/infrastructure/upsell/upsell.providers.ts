import type { Provider } from '@nestjs/common';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { OfferOptionsService } from '../../application/upsell/offer-options.service';
import { CodOrderRows } from '../cod-order-rows.adapter';
import { CodOrderEditProjection } from '../edit/cod-order-projection.adapter';
import { VendureOrderEditor } from '../edit/vendure-order-editor';
import { OfferQuantityTiers } from './offer-tiers.adapter';

/** What the upsell use case is built over, in `inject` order. */
type UpsellDeps = [
  CodOrderRows,
  CodOrderEditProjection,
  VendureOrderEditor,
  OfferQuantityTiers,
  OrderEditService,
  OrderFlowSignals,
];

/** The agent upsell over the edit's own adapters and preview (D4304); those come from EDIT_PROVIDERS. */
export const UPSELL_PROVIDERS: Provider[] = [
  OfferQuantityTiers,
  {
    provide: OfferOptionsService,
    useFactory: (...[orders, projection, editor, tiers, edits, signals]: UpsellDeps) =>
      new OfferOptionsService({ orders, projection, editor, tiers, edits, signals }),
    inject: [
      CodOrderRows,
      CodOrderEditProjection,
      VendureOrderEditor,
      OfferQuantityTiers,
      OrderEditService,
      ORDER_OPS_SIGNALS,
    ],
  },
];
