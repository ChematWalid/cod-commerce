import { CarriersPlugin } from '@cod/plugin-carriers';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { TrackingPlugin } from '@cod/plugin-tracking';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AcceptanceController } from './api/acceptance.controller';
import { ExchangeController } from './api/exchange.controller';
import { OrderReturnsController } from './api/order-returns.controller';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { ReturnsListController } from './api/returns-list.controller';
import { ReturnsController } from './api/returns.controller';
import { ReturnsTranslations } from './api/returns-translations';
import { ReturnRefunds } from './application/return-refunds';
import { RETURNED_STOCK_REGISTRAR } from './domain/ports/returned-stock.port';
import { ArchivedStoreHook } from './infrastructure/archived-store.hook';
import { ACCEPTANCE_PROVIDERS } from './infrastructure/acceptance.providers';
import { CORRECTED_RETURNS_PROVIDERS } from './infrastructure/corrected-returns.adapter';
import { FOUND_EXCHANGE_PROVIDERS } from './infrastructure/found-exchange.providers';
import { EXCHANGE_PROVIDERS } from './infrastructure/exchange.providers';
import { OPEN_RETURN_PROVIDERS } from './infrastructure/open-return.providers';
import { PROCESS_RETURN_PROVIDERS } from './infrastructure/process-return.providers';
import { ReturnRecordItemEntity } from './infrastructure/return-record-item.entity';
import { ReturnRecordLineEntity } from './infrastructure/return-record-line.entity';
import { ReturnRecordEntity } from './infrastructure/return-record.entity';
import { RETURNS_LIST_PROVIDERS } from './infrastructure/returns-list.providers';

const CONTROLLERS = [
  ReturnsListController,
  OrderReturnsController,
  ExchangeController,
  AcceptanceController,
  ReturnsController,
];

/** Returns and exchanges (P5.S3). This module only wires the layers. */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    OrderIntakePlugin,
    OrderOpsPlugin,
    CarriersPlugin,
    TrackingPlugin,
    PlatformOutboxPlugin,
  ],
  entities: [ReturnRecordEntity, ReturnRecordItemEntity, ReturnRecordLineEntity],
  providers: [
    ReturnsTranslations,
    ArchivedStoreHook,
    ...OPEN_RETURN_PROVIDERS,
    ...PROCESS_RETURN_PROVIDERS,
    ...EXCHANGE_PROVIDERS,
    ...FOUND_EXCHANGE_PROVIDERS,
    ...CORRECTED_RETURNS_PROVIDERS,
    ...ACCEPTANCE_PROVIDERS,
    ...RETURNS_LIST_PROVIDERS,
  ],
  controllers: CONTROLLERS,
  exports: [RETURNED_STOCK_REGISTRAR, ReturnRefunds],
  compatibility: '^3.8.0',
  dashboard: './dashboard/index.tsx',
})
export class ReturnsPlugin implements NestModule {
  /** REST refusals are translated, like GraphQL ones. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CONTROLLERS);
  }
}
