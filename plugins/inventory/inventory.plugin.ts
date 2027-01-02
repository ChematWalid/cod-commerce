import { CarriersPlugin } from '@cod/plugin-carriers';
import { CatalogPlugin } from '@cod/plugin-catalog';
import { CatalogImportPlugin } from '@cod/plugin-catalog-import';
import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformJobsPlugin } from '@cod/plugin-platform-jobs';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { ReturnsPlugin } from '@cod/plugin-returns';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { TrackingPlugin } from '@cod/plugin-tracking';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CountDesk } from './api/count-desk';
import { InventoryController } from './api/inventory.controller';
import { InventoryTranslations } from './api/inventory-translations';
import { LocationsController } from './api/locations/locations.controller';
import { TransfersController } from './api/locations/transfers.controller';
import { MissingController } from './api/missing.controller';
import { OrderCostsController } from './api/order-costs.controller';
import { PackagingController } from './api/packaging/packaging.controller';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { OptionMovesController } from './api/option-moves.controller';
import { StockDesk } from './api/stock-desk';
import { OPTION_MOVE_PROVIDERS } from './infrastructure/option-move.providers';
import { StockEntriesController } from './api/stock-entries.controller';
import { StockReaches } from './api/stock-reaches';
import { StockReadsController } from './api/stock-reads.controller';
import { StockSheetDesk } from './api/stock-sheet-desk';
import { StockSheetsController } from './api/stock-sheets.controller';
import { CORRECTED_STOCK_PROVIDERS } from './infrastructure/corrected-stock.providers';
import { configureHoldCheck } from './infrastructure/hold-check/hold-check.task';
import { HoldFiguresReader } from './infrastructure/hold-check/hold-figures.reader';
import { INVENTORY_ENTITIES } from './infrastructure/inventory-entities';
import { InventoryMovementPartitions } from './infrastructure/inventory-movement-partitions';
import { FULFILMENT_PLACES_PROVIDERS } from './infrastructure/locations/fulfilment-places.providers';
import { LOCATION_PROVIDERS } from './infrastructure/locations/location.providers';
import { MISSING_UNITS_PROVIDERS } from './infrastructure/missing-units.providers';
import { MOVEMENT_RECORDER_PROVIDERS } from './infrastructure/movement-recorder.providers';
import { PACKAGING_PROVIDERS } from './infrastructure/packaging/packaging.providers';
import { INVENTORY_READERS, ORDER_STOCK_PROVIDERS } from './infrastructure/order-stock.providers';
import { RETURN_STOCK_PROVIDERS } from './infrastructure/return-stock.providers';
import { SoldOutWatcher } from './infrastructure/sold-out.watcher';
import { STOCK_DESK_PROVIDERS } from './infrastructure/stock-desk.providers';
import { STOCK_READS_PROVIDERS } from './infrastructure/stock-reads.providers';
import { STOCK_SHEET_PROVIDERS } from './infrastructure/stock-sheet.providers';

@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    RateLimitPlugin,
    CatalogPlugin,
    CatalogImportPlugin,
    CatalogPacksPlugin,
    OrderIntakePlugin,
    OrderOpsPlugin,
    CarriersPlugin,
    TrackingPlugin,
    ReturnsPlugin,
    PlatformJobsPlugin,
    PlatformOutboxPlugin,
    PlatformPartitionsPlugin,
  ],
  entities: INVENTORY_ENTITIES,
  providers: [
    InventoryMovementPartitions,
    InventoryTranslations,
    StockDesk,
    CountDesk,
    StockReaches,
    StockSheetDesk,
    ...MOVEMENT_RECORDER_PROVIDERS,
    ...STOCK_DESK_PROVIDERS,
    ...OPTION_MOVE_PROVIDERS,
    ...STOCK_READS_PROVIDERS,
    ...STOCK_SHEET_PROVIDERS,
    ...ORDER_STOCK_PROVIDERS,
    ...RETURN_STOCK_PROVIDERS,
    ...LOCATION_PROVIDERS,
    ...FULFILMENT_PLACES_PROVIDERS,
    ...CORRECTED_STOCK_PROVIDERS,
    ...MISSING_UNITS_PROVIDERS,
    ...PACKAGING_PROVIDERS,
    SoldOutWatcher,
    HoldFiguresReader,
  ],
  exports: INVENTORY_READERS,
  controllers: [
    InventoryController,
    LocationsController,
    TransfersController,
    OptionMovesController,
    StockEntriesController,
    StockReadsController,
    StockSheetsController,
    MissingController,
    OrderCostsController,
    PackagingController,
  ],
  compatibility: '^3.8.0',
  configuration: configureHoldCheck,
  dashboard: './dashboard/index.tsx',
})
export class InventoryPlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RestI18nMiddleware)
      .forRoutes(
        InventoryController,
        LocationsController,
        TransfersController,
        OptionMovesController,
        StockEntriesController,
        StockReadsController,
        StockSheetsController,
        MissingController,
        OrderCostsController,
        PackagingController,
      );
  }
}
