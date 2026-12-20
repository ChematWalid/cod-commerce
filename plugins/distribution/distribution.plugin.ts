import { CatalogPlugin } from '@cod/plugin-catalog';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { TeamPlugin } from '@cod/plugin-team';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';

/**
 * Order distribution (P4.S4): hands new orders to team members (evenly, in turn or nobody) after the business's rules
 * and the product order managers, takes stale orders back by working-hour minutes, and lets managers assign by hand.
 * Registered after OrderOpsPlugin, whose timeline and gates it uses through the order-ops entry. This module only wires
 * the layers; the providers, entities and routes arrive with their tasks.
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
  ],
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class DistributionPlugin {}
