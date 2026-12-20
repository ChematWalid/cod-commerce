import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { SpamPlugin } from '@cod/plugin-spam';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CustomerCallers } from './api/customer-callers';
import { BuyerStandings } from './application/buyer-standings.service';
import { CustomersController } from './api/customers.controller';
import { CustomerEntity } from './infrastructure/customer.entity';
import { CUSTOMERS_API_PROVIDERS } from './infrastructure/customers-api.providers';
import { CUSTOMER_PROJECTION_PROVIDERS } from './infrastructure/customer-projection.providers';
import { configureCustomerRebuild } from './infrastructure/customer-rebuild.task';

/**
 * Customers (P4.S7): a business-wide buyer list and record derived from orders (D4700), projected from order-intake's
 * buyer reader and the order and ban events, with the ban standing spam owns (D4706), and served over REST to the
 * stores the caller reaches (D4703); a block bans through spam and cancels through order-ops (D4705). This module only
 * wires the layers.
 */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    PlatformOutboxPlugin,
    RateLimitPlugin,
    OrderIntakePlugin,
    SpamPlugin,
    OrderOpsPlugin,
  ],
  entities: [CustomerEntity],
  providers: [...CUSTOMER_PROJECTION_PROVIDERS, ...CUSTOMERS_API_PROVIDERS, CustomerCallers],
  // A buyer's ban standing, for the order lists and pages (D4706).
  exports: [BuyerStandings],
  controllers: [CustomersController],
  configuration: configureCustomerRebuild,
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
// No order-page ban capability is registered: its Ban button has no click handler nor customer id yet (dead button).
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class CustomersPlugin {}
