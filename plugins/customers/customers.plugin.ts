import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CustomerEntity } from './infrastructure/customer.entity';

/**
 * Customers (P4.S7): a business-wide buyer list and record derived from orders (D4700), with the ban standing spam
 * owns (D4706). This module only wires the layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: [CustomerEntity],
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class CustomersPlugin {}
