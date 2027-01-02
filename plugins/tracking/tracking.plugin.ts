import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { CarriersPlugin } from '@cod/plugin-carriers';
import { CatalogPlugin } from '@cod/plugin-catalog';
import { CatalogImportPlugin } from '@cod/plugin-catalog-import';
import { GeoPlugin } from '@cod/plugin-geo';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformJobsPlugin } from '@cod/plugin-platform-jobs';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, type RuntimeVendureConfig, VendurePlugin } from '@vendure/core';
import { DeliveryExportController } from './api/delivery-export.controller';
import { LabelsController } from './api/labels.controller';
import { ParcelActionsController } from './api/parcel-actions.controller';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { TrackingQueries } from './api/tracking-queries';
import { TrackingTranslations } from './api/tracking-translations';
import { TrackingController } from './api/tracking.controller';
import { ApplyParcelEventService } from './application/apply-parcel-event.service';
import { CarrierEventsService } from './application/carrier-events.service';
import { ParcelEndIds } from './application/parcel-end-ids.service';
import { RegisteredCorrectedStock } from './infrastructure/corrected-stock.registry';
import { CORRECTED_RETURNS_REGISTRAR } from './domain/ports/corrected-returns.port';
import { CORRECTED_STOCK_REGISTRAR } from './domain/ports/corrected-stock.port';
import { APPLY_PARCEL_EVENT_PROVIDERS } from './infrastructure/apply-parcel-event.providers';
import { ExportCarrierNamesRegistration } from './infrastructure/export-carrier-names.registration';
import { lateParcelTask } from './infrastructure/late-parcel.task';
import { labelExpiryTask } from './infrastructure/labels/label-expiry.task';
import { LABEL_PROVIDERS } from './infrastructure/labels/label.providers';
import { LATE_SCAN_PROVIDERS } from './infrastructure/late-scan.providers';
import { POLL_PROVIDERS } from './infrastructure/polling/poll.providers';
import { carrierPollTickTask } from './infrastructure/polling/poll-tick.task';
import { PARCEL_ACTION_PROVIDERS } from './infrastructure/parcel-action.providers';
import { TRACKING_LIST_PROVIDERS } from './infrastructure/tracking-list.providers';
import { ParcelEndBackfill, parcelEndBackfillTask } from './infrastructure/parcel-end-backfill';
import { ParcelEventsBootstrap } from './infrastructure/parcel-events-bootstrap';
import { TRACKING_ENTITIES } from './infrastructure/tracking-entities';

const CONTROLLERS = [TrackingController, ParcelActionsController, DeliveryExportController, LabelsController];

/** Registers tracking's scheduled tasks once, replacing earlier registrations of the same ids. */
export function configureTrackingTasks(config: RuntimeVendureConfig): RuntimeVendureConfig {
  const own = [lateParcelTask, labelExpiryTask, carrierPollTickTask, parcelEndBackfillTask];
  const others = config.schedulerOptions.tasks.filter((task) => !own.some(({ id }) => id === task.id));
  config.schedulerOptions.tasks = [...others, ...own];
  return config;
}

/** Tracking (P5.S2): the history of dispatched parcels. This module only wires the layers. */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    RateLimitPlugin,
    PlatformJobsPlugin,
    CatalogPlugin,
    CatalogImportPlugin,
    GeoPlugin,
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
    TrackingQueries,
    ...APPLY_PARCEL_EVENT_PROVIDERS,
    ...TRACKING_LIST_PROVIDERS,
    ...PARCEL_ACTION_PROVIDERS,
    ...LATE_SCAN_PROVIDERS,
    ParcelEndBackfill,
    ...POLL_PROVIDERS,
    ...LABEL_PROVIDERS,
    ExportCarrierNamesRegistration,
  ],
  controllers: CONTROLLERS,
  exports: [
    ApplyParcelEventService,
    CarrierEventsService,
    ParcelEndIds,
    CORRECTED_RETURNS_REGISTRAR,
    CORRECTED_STOCK_REGISTRAR,
    RegisteredCorrectedStock,
  ],
  configuration: configureTrackingTasks,
  compatibility: '^3.8.0',
  dashboard: './dashboard/index.tsx',
})
export class TrackingPlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CONTROLLERS);
  }
}
