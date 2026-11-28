import { OffersPlugin } from '@cod/plugin-offers';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CodOrderHistoryRepository } from './infrastructure/cod-order-history.repository';
import { OffersBuyerHistoryAdapter } from './infrastructure/offers-buyer-history.adapter';
import { ORDER_INTAKE_ENTITIES } from './infrastructure/order-intake-entities';
import { VendureOrderWriter } from './infrastructure/vendure-order-writer';
import { configureOrderMechanics } from './infrastructure/vendure/configure-order-mechanics';
import { OrderChannelConvergeService } from './infrastructure/vendure/order-channel-converge.service';
import { OrderChannelProvisioning } from './infrastructure/vendure/order-channel-provisioning';
import { OrderIntakeLifecycleHook } from './infrastructure/vendure/order-intake-lifecycle.hook';
import { SaleableStockCheck } from './infrastructure/vendure/saleable-stock';
import { StoreChannelContexts } from './infrastructure/vendure/store-channel-contexts';

/**
 * Cash-on-delivery order intake (P3.S4): a buyer's signed store submit becomes one pending Vendure order, its
 * `cod_order` read-model row and one `order.placed` event; a held intake leaves an `intake_hold` row instead (D3411).
 * Tenancy scopes the read-model tables (ADR 0002) and calls the store-creation hook that provisions each channel's COD
 * order rows (D3407); the configuration step installs the ADR 0004/0009 order mechanics (D3406). The offers read the
 * buyer history and per-buyer usage from `cod_order` through their registrars (D3416). This module only wires the
 * layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, OffersPlugin],
  entities: ORDER_INTAKE_ENTITIES,
  providers: [
    StoreChannelContexts,
    OrderChannelProvisioning,
    OrderChannelConvergeService,
    OrderIntakeLifecycleHook,
    SaleableStockCheck,
    VendureOrderWriter,
    CodOrderHistoryRepository,
    OffersBuyerHistoryAdapter,
  ],
  exports: [OrderChannelConvergeService],
  configuration: configureOrderMechanics,
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its layers are wired through the decorator alone.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class OrderIntakePlugin {}
