import { CatalogImportPlugin } from '@cod/plugin-catalog-import';
import { DeliveryPricingPlugin } from '@cod/plugin-delivery-pricing';
import { GeoPlugin } from '@cod/plugin-geo';
import { OffersPlugin } from '@cod/plugin-offers';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { PlatformJobsPlugin } from '@cod/plugin-platform-jobs';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule, OnApplicationBootstrap } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ActionStores } from './api/action-stores';
import { OrderActions } from './api/order-actions';
import { OrderActionsController } from './api/order-actions.controller';
import { OrderActionsResolver } from './api/order-actions.resolver';
import { CustomFieldActions } from './api/custom-fields/custom-field-actions';
import { DeliveryOptions } from './api/delivery/delivery-options';
import { DeliveryOptionsController } from './api/delivery/delivery-options.controller';
import { DeliveryOptionsResolver } from './api/delivery/delivery-options.resolver';
import { OrderDetailController } from './api/detail/order-detail.controller';
import { OrderDetailResolver } from './api/detail/order-detail.resolver';
import { OrderDetails } from './api/detail/order-details';
import { OrderDiscounts } from './api/discounts/order-discounts';
import { OrderDiscountsController } from './api/discounts/order-discounts.controller';
import { OrderDiscountsResolver } from './api/discounts/order-discounts.resolver';
import { ClientHistories } from './api/client-history/client-histories';
import { ClientHistoryController } from './api/client-history/client-history.controller';
import { ClientHistoryResolver } from './api/client-history/client-history.resolver';
import { CustomFieldsController } from './api/custom-fields/custom-fields.controller';
import { CustomFieldsResolver } from './api/custom-fields/custom-fields.resolver';
import { OrderEditController } from './api/edit/order-edit.controller';
import { OrderEditResolver } from './api/edit/order-edit.resolver';
import { OrderEdits } from './api/edit/order-edits';
import { OrderMergeController } from './api/merge/order-merge.controller';
import { OrderMerges } from './api/merge/order-merges';
import { OrderBulkActions } from './api/order-bulk-actions';
import { OrderBulkController } from './api/order-bulk.controller';
import { OrderBulkResolver } from './api/order-bulk.resolver';
import { OrderDuplicates } from './api/order-duplicates';
import { OrderDuplicatesController } from './api/order-duplicates.controller';
import { OrderDuplicatesResolver } from './api/order-duplicates.resolver';
import { OrderExportController } from './api/order-export.controller';
import { OrderExportResolver } from './api/order-export.resolver';
import { OrderExports } from './api/order-exports';
import { OrderList } from './api/order-list';
import { OrderListController } from './api/order-list.controller';
import { OrderListResolver } from './api/order-list.resolver';
import { OrderNotes } from './api/order-notes';
import { OrderNotesController } from './api/order-notes.controller';
import { OrderNotesResolver } from './api/order-notes.resolver';
import { OrderOpsTranslations } from './api/order-ops-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { orderOpsAdminApiSchema } from './api/schema';
import { SettingsActions } from './api/settings-actions';
import { SettingsGate } from './api/settings-gate';
import { SettingsController } from './api/settings.controller';
import { SettingsResolver } from './api/settings.resolver';
import { OrderStockController } from './api/stock/order-stock.controller';
import { OrderStocks } from './api/stock/order-stocks';
import { UpsellController } from './api/upsell/upsell.controller';
import { UpsellOptions } from './api/upsell/upsell-options';
import { UpsellResolver } from './api/upsell/upsell.resolver';
import { VendureMutationsResolver } from './api/vendure-mutations.resolver';
import { VendureStockFieldsInterceptor } from './api/vendure-stock-fields.interceptor';
import { VendureStoreChannelsInterceptor } from './api/vendure-store-channels.interceptor';
import { DuplicateOrderService } from './application/duplicate-order.service';
import { OrderCommentsService } from './application/order-comments.service';
import { OrderListService } from './application/order-list.service';
import { ORDER_OPS_METER, type OrderOpsMeter } from './domain/ports/order-ops-meter.port';
import { FOUND_PARCEL_ORDERS } from './application/dispatch/found-parcel-orders.port';
import { ORDER_DISPATCH } from './application/dispatch/order-dispatch.port';
import { ORDER_CANCELLER } from './application/order-canceller';
import { ORDER_TIMELINE_WRITER } from './application/order-timeline-writer';
import { ExportCarrierNames } from './infrastructure/export-carrier-names';
import { CarrierSilence } from './infrastructure/carrier-silence';
import { LabelStatuses } from './infrastructure/label-statuses';
import { FULFILMENT_PLACES_REGISTRAR } from './infrastructure/fulfilment-places.registry';
import { LIVE_PARCEL_REGISTRAR } from './infrastructure/live-parcel.registry';
import { configureConsistencyCheck, startDriftCount } from './infrastructure/consistency-check.task';
import { CLIENT_HISTORY_PROVIDERS } from './infrastructure/client-history/client-history.providers';
import { CUSTOM_FIELDS_PROVIDERS } from './infrastructure/custom-fields/custom-fields.providers';
import { BAN_CAPABILITY_REGISTRAR } from './infrastructure/detail/ban-capability.registry';
import { FOUND_EXCHANGE_REGISTRAR } from './infrastructure/vendure/found-exchange.registry';
import { EXCHANGE_CONFLICT_REGISTRAR } from './infrastructure/detail/exchange-conflict.registry';
import { DETAIL_PROVIDERS } from './infrastructure/detail/detail.providers';
import { DISCOUNT_PROVIDERS } from './infrastructure/discounts/discounts.providers';
import { DUPLICATE_PROVIDERS } from './infrastructure/duplicate.providers';
import { EDIT_PROVIDERS } from './infrastructure/edit/edit.providers';
import { MERGE_PROVIDERS } from './infrastructure/merge/merge.providers';
import { ORDER_ACTIONS_PROVIDERS } from './infrastructure/order-actions.providers';
import { ORDER_EXPORT_PROVIDERS } from './infrastructure/order-export.providers';
import { OrderListAdapter } from './infrastructure/order-list.adapter';
import { RegisteredListStandings } from './infrastructure/order-list-standings.adapter';
import { ORDER_OPS_ENTITIES } from './infrastructure/order-ops-entities';
import { ORDER_OPS_PROVIDERS } from './infrastructure/order-ops.providers';
import { SettingsActivityAdapter } from './infrastructure/settings-activity.adapter';
import { SETTINGS_PROVIDERS } from './infrastructure/settings.providers';
import { UPSELL_PROVIDERS } from './infrastructure/upsell/upsell.providers';
import { PRE_CONFIRM_CHECKS } from './infrastructure/pre-confirm-checks';
import { configureFulfilmentProcess } from './infrastructure/vendure/order-ops-fulfilment-process';
import { configureOrderOpsProcess } from './infrastructure/vendure/order-ops-process';

/** Every REST controller of order-ops. */
export const ORDER_OPS_REST_CONTROLLERS = [
  // First: its `GET /orders/counts` must match before any `GET /orders/:id` route.
  OrderListController,
  OrderExportController,
  SettingsController,
  OrderActionsController,
  OrderNotesController,
  OrderDuplicatesController,
  CustomFieldsController,
  OrderEditController,
  OrderMergeController,
  OrderDiscountsController,
  DeliveryOptionsController,
  ClientHistoryController,
  UpsellController,
  OrderDetailController,
  OrderStockController,
  OrderBulkController,
];

/**
 * The COD order lifecycle after intake (P4.S1): legal transitions on top of order intake's process, status history
 * and the merchant order actions. Registered after OrderIntakePlugin, whose `cod_order` read model it projects onto
 * through the intake entry (D4100). Its own tables are the business's cancel reasons, custom statuses and order
 * settings, the order comments and the monthly-partitioned `order_event` timeline (D4103). Each status change writes
 * its timeline row and its outbox events (D4104) in the transition's transaction. The merchant order actions run
 * through Vendure's transitions; staff read an order's timeline and keep comments on it; other plugins add pre-confirm checks through the exported `PRE_CONFIRM_CHECKS`
 * registrar (D4105), and customers cancels a blocked buyer's unshipped orders through `ORDER_CANCELLER` (D4705), and carriers dispatches orders through `ORDER_DISPATCH` (D5111); staff duplicate an order through intake's dashboard placer (D4110) and list orders and tab counts through intake's list (D4200) and export them to catalog-import's private bucket (D4207). Settings writes record rbac's
 * activity rows (D4113), with the client address `RateLimitPlugin` resolves. This module only wires the layers.
 */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    PlatformPartitionsPlugin,
    PlatformOutboxPlugin,
    OffersPlugin,
    OrderIntakePlugin,
    GeoPlugin,
    DeliveryPricingPlugin,
    RateLimitPlugin,
    // The export's private bucket, file writers and job registrar (D4207, D4208), the queue and its reconciler, and
    // the place names it writes (geo's town directory).
    CatalogImportPlugin,
    PlatformJobsPlugin,
  ],
  entities: ORDER_OPS_ENTITIES,
  providers: [
    { provide: APP_INTERCEPTOR, useClass: VendureStockFieldsInterceptor },
    { provide: APP_INTERCEPTOR, useClass: VendureStoreChannelsInterceptor },
    ...ORDER_OPS_PROVIDERS,
    ...SETTINGS_PROVIDERS,
    ...ORDER_ACTIONS_PROVIDERS,
    ...DUPLICATE_PROVIDERS,
    ...EDIT_PROVIDERS,
    ...MERGE_PROVIDERS,
    ...DISCOUNT_PROVIDERS,
    OrderDiscounts,
    DeliveryOptions,
    ...CUSTOM_FIELDS_PROVIDERS,
    ...CLIENT_HISTORY_PROVIDERS,
    ...DETAIL_PROVIDERS,
    OrderDetails,
    OrderStocks,
    ...UPSELL_PROVIDERS,
    UpsellOptions,
    ClientHistories,
    CustomFieldActions,
    OrderEdits,
    OrderMerges,
    SettingsGate,
    SettingsActions,
    ActionStores,
    OrderActions,
    { provide: ORDER_CANCELLER, useExisting: OrderActions },
    OrderNotes,
    OrderOpsTranslations,
    OrderDuplicates,
    OrderListAdapter,
    RegisteredListStandings,
    {
      provide: OrderListService,
      useFactory: (list: OrderListAdapter, meter: OrderOpsMeter, standings: RegisteredListStandings) =>
        new OrderListService(list, meter, standings),
      inject: [OrderListAdapter, ORDER_OPS_METER, RegisteredListStandings],
    },
    OrderList,
    OrderBulkActions,
    ...ORDER_EXPORT_PROVIDERS,
    OrderExports,
    LabelStatuses,
    CarrierSilence,
  ],
  exports: [
    LabelStatuses,
    CarrierSilence,
    OrderExports,
    ExportCarrierNames,
    PRE_CONFIRM_CHECKS,
    ORDER_TIMELINE_WRITER,
    BAN_CAPABILITY_REGISTRAR,
    EXCHANGE_CONFLICT_REGISTRAR,
    LIVE_PARCEL_REGISTRAR,
    FULFILMENT_PLACES_REGISTRAR,
    DuplicateOrderService,
    ORDER_CANCELLER,
    ORDER_DISPATCH,
    FOUND_PARCEL_ORDERS,
    FOUND_EXCHANGE_REGISTRAR,
    SettingsGate,
    ActionStores,
    OrderCommentsService,
    SettingsActivityAdapter,
  ],
  controllers: ORDER_OPS_REST_CONTROLLERS,
  adminApiExtensions: {
    schema: orderOpsAdminApiSchema,
    resolvers: [
      SettingsResolver,
      OrderActionsResolver,
      VendureMutationsResolver,
      OrderNotesResolver,
      OrderDuplicatesResolver,
      CustomFieldsResolver,
      OrderEditResolver,
      OrderDiscountsResolver,
      DeliveryOptionsResolver,
      ClientHistoryResolver,
      UpsellResolver,
      OrderDetailResolver,
      OrderListResolver,
      OrderBulkResolver,
      OrderExportResolver,
    ],
  },
  configuration: (config) => configureConsistencyCheck(configureFulfilmentProcess(configureOrderOpsProcess(config))),
  compatibility: '^3.8.0',
  dashboard: './dashboard/index.tsx',
})
export class OrderOpsPlugin implements NestModule, OnApplicationBootstrap {
  onApplicationBootstrap(): void {
    startDriftCount();
  }

  /** REST refusals are translated, like GraphQL ones. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...ORDER_OPS_REST_CONTROLLERS);
  }
}
