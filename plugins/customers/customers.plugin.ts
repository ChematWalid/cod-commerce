import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { SpamPlugin } from '@cod/plugin-spam';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CustomerEntity } from './infrastructure/customer.entity';
import { CUSTOMER_PROJECTION_PROVIDERS } from './infrastructure/customer-projection.providers';
import { configureCustomerRebuild } from './infrastructure/customer-rebuild.task';

/**
 * Customers (P4.S7): a business-wide buyer list and record derived from orders (D4700), projected from order-intake's
 * buyer reader and the order and ban events, with the ban standing spam owns (D4706). This module only wires the
 * layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformOutboxPlugin, OrderIntakePlugin, SpamPlugin],
  entities: [CustomerEntity],
  providers: [...CUSTOMER_PROJECTION_PROVIDERS],
  configuration: configureCustomerRebuild,
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class CustomersPlugin {}
