import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { OrderOpsTranslations } from './api/order-ops-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { orderOpsAdminApiSchema } from './api/schema';
import { SettingsActions } from './api/settings-actions';
import { SettingsController } from './api/settings.controller';
import { SettingsResolver } from './api/settings.resolver';
import { ORDER_OPS_ENTITIES } from './infrastructure/order-ops-entities';
import { ORDER_OPS_PROVIDERS } from './infrastructure/order-ops.providers';
import { SETTINGS_PROVIDERS } from './infrastructure/settings.providers';
import { configureOrderOpsProcess } from './infrastructure/vendure/order-ops-process';

/** Every REST controller of order-ops. */
export const ORDER_OPS_REST_CONTROLLERS = [SettingsController];

/**
 * The COD order lifecycle after intake (P4.S1): legal transitions on top of order intake's process, status history
 * and the merchant order actions. Registered after OrderIntakePlugin, whose `cod_order` read model it projects onto
 * through the intake entry (D4100). Its own tables are the business's cancel reasons, custom statuses and order
 * settings, the order comments and the monthly-partitioned `order_event` timeline (D4103). Each status change writes
 * its timeline row and its outbox events (D4104) in the transition's transaction. Settings writes record rbac's
 * activity rows (D4113), with the client address `RateLimitPlugin` resolves. This module only wires the layers.
 */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    PlatformPartitionsPlugin,
    PlatformOutboxPlugin,
    OrderIntakePlugin,
    RateLimitPlugin,
  ],
  entities: ORDER_OPS_ENTITIES,
  providers: [...ORDER_OPS_PROVIDERS, ...SETTINGS_PROVIDERS, SettingsActions, OrderOpsTranslations],
  controllers: ORDER_OPS_REST_CONTROLLERS,
  adminApiExtensions: { schema: orderOpsAdminApiSchema, resolvers: [SettingsResolver] },
  configuration: configureOrderOpsProcess,
  compatibility: '^3.8.0',
  dashboard: './dashboard/index.tsx',
})
export class OrderOpsPlugin implements NestModule {
  /** REST refusals are translated, like GraphQL ones. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...ORDER_OPS_REST_CONTROLLERS);
  }
}
