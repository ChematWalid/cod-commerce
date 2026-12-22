import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { CarriersPlugin } from '@cod/plugin-carriers';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { DeliveryExportController } from './api/delivery-export.controller';
import { ParcelActionsController } from './api/parcel-actions.controller';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { TrackingTranslations } from './api/tracking-translations';
import { TrackingController } from './api/tracking.controller';
import { ApplyParcelEventService } from './application/apply-parcel-event.service';
import { APPLY_PARCEL_EVENT_PROVIDERS } from './infrastructure/apply-parcel-event.providers';
import { ExportCarrierNamesRegistration } from './infrastructure/export-carrier-names.registration';
import { configureLateParcelScan } from './infrastructure/late-parcel.task';
import { LATE_SCAN_PROVIDERS } from './infrastructure/late-scan.providers';
import { PARCEL_ACTION_PROVIDERS } from './infrastructure/parcel-action.providers';
import { TRACKING_LIST_PROVIDERS } from './infrastructure/tracking-list.providers';
import { ParcelEventsBootstrap } from './infrastructure/parcel-events-bootstrap';
import { TRACKING_ENTITIES } from './infrastructure/tracking-entities';

/** Tracking (P5.S2): the history of dispatched parcels. This module only wires the layers. */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    PlatformPartitionsPlugin,
    PlatformOutboxPlugin,
    OrderIntakePlugin,
    OrderOpsPlugin,
    CarriersPlugin,
  ],
  entities: TRACKING_ENTITIES,
  providers: [
    ParcelEventsBootstrap,
    TrackingTranslations,
    ...APPLY_PARCEL_EVENT_PROVIDERS,
    ...TRACKING_LIST_PROVIDERS,
    ...PARCEL_ACTION_PROVIDERS,
    ...LATE_SCAN_PROVIDERS,
    ExportCarrierNamesRegistration,
  ],
  controllers: [TrackingController, ParcelActionsController, DeliveryExportController],
  exports: [ApplyParcelEventService],
  configuration: configureLateParcelScan,
  compatibility: '^3.8.0',
})
export class TrackingPlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(TrackingController, ParcelActionsController, DeliveryExportController);
  }
}
