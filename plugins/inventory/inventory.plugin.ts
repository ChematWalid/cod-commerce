import { CatalogPlugin } from '@cod/plugin-catalog';
import { CatalogPacksPlugin } from '@cod/plugin-catalog-packs';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { InventoryController } from './api/inventory.controller';
import { InventoryTranslations } from './api/inventory-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { StockDesk } from './api/stock-desk';
import { INVENTORY_ENTITIES } from './infrastructure/inventory-entities';
import { InventoryMovementPartitions } from './infrastructure/inventory-movement-partitions';
import { MOVEMENT_RECORDER_PROVIDERS } from './infrastructure/movement-recorder.providers';
import { STOCK_DESK_PROVIDERS } from './infrastructure/stock-desk.providers';

@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    RateLimitPlugin,
    CatalogPlugin,
    CatalogPacksPlugin,
    OrderIntakePlugin,
    PlatformOutboxPlugin,
    PlatformPartitionsPlugin,
  ],
  entities: INVENTORY_ENTITIES,
  providers: [
    InventoryMovementPartitions,
    InventoryTranslations,
    StockDesk,
    ...MOVEMENT_RECORDER_PROVIDERS,
    ...STOCK_DESK_PROVIDERS,
  ],
  controllers: [InventoryController],
  compatibility: '^3.8.0',
})
export class InventoryPlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(InventoryController);
  }
}
