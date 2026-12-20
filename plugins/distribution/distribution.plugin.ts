import { CatalogPlugin } from '@cod/plugin-catalog';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TeamPlugin } from '@cod/plugin-team';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { AssigneeController } from './api/assignee.controller';
import { DistributionTranslations } from './api/distribution-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { AssignmentRulesController } from './api/rules.controller';
import { AssignmentSettingsController } from './api/settings.controller';
import { ASSIGN_PLACED_PROVIDERS } from './infrastructure/assign-placed.providers';
import { AssignmentRuleRepository } from './infrastructure/assignment-rule.repository';
import { AssignmentSettingsRepository } from './infrastructure/assignment-settings.repository';
import { DISTRIBUTION_API_PROVIDERS } from './infrastructure/distribution-api.providers';
import { DISTRIBUTION_ENTITIES } from './infrastructure/distribution-entities';
import { MANUAL_ASSIGN_PROVIDERS } from './infrastructure/manual-assign.providers';
import { PgDistributionLock } from './infrastructure/pg-distribution-lock';
import { RECLAIM_PROVIDERS } from './infrastructure/reclaim.providers';
import { configureReclaim } from './infrastructure/reclaim.task';

/** Every REST controller of distribution (D4417). */
export const DISTRIBUTION_REST_CONTROLLERS = [
  AssignmentSettingsController,
  AssignmentRulesController,
  AssigneeController,
];

/**
 * Order distribution (P4.S4): hands new orders to team members (evenly, in turn or nobody) after the business's rules
 * and the product order managers, takes stale orders back by working-hour minutes, and lets managers assign by hand.
 * Registered after OrderOpsPlugin, whose timeline and gates it uses through the order-ops entry. This module only wires
 * the layers. Settings and rules writes record rbac's activity rows, with the client address `RateLimitPlugin` resolves.
 * The reclaim runs as the `distribution-reclaim` scheduled task (D4415).
 */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    PlatformOutboxPlugin,
    OrderIntakePlugin,
    OrderOpsPlugin,
    TeamPlugin,
    CatalogPlugin,
    RateLimitPlugin,
  ],
  entities: DISTRIBUTION_ENTITIES,
  providers: [
    AssignmentSettingsRepository,
    AssignmentRuleRepository,
    PgDistributionLock,
    ...ASSIGN_PLACED_PROVIDERS,
    ...DISTRIBUTION_API_PROVIDERS,
    ...MANUAL_ASSIGN_PROVIDERS,
    ...RECLAIM_PROVIDERS,
    DistributionTranslations,
  ],
  controllers: DISTRIBUTION_REST_CONTROLLERS,
  configuration: (config) => configureReclaim(config),
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class DistributionPlugin implements NestModule {
  /** REST refusals are translated, like GraphQL ones. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...DISTRIBUTION_REST_CONTROLLERS);
  }
}
