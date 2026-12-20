import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { BAN_CAPABILITY_REGISTRAR, type BanCapabilityRegistrar, OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { SpamPlugin } from '@cod/plugin-spam';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CustomerBanCheck } from './api/customer-ban-check';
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
 * stores the caller reaches (D4703); a block bans through spam and cancels through order-ops (D4705), and the order
 * page's Ban button follows the same authority (D4707). This module only wires the layers.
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
  providers: [...CUSTOMER_PROJECTION_PROVIDERS, ...CUSTOMERS_API_PROVIDERS, CustomerCallers, CustomerBanCheck],
  // A buyer's ban standing, for the order lists and pages (D4706).
  exports: [BuyerStandings],
  controllers: [CustomersController],
  configuration: configureCustomerRebuild,
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class CustomersPlugin implements OnModuleInit {
  constructor(
    @Inject(BAN_CAPABILITY_REGISTRAR) private readonly bans: BanCapabilityRegistrar,
    @Inject(CustomerBanCheck) private readonly banCheck: CustomerBanCheck,
  ) {}

  /** Turns on the order page's Ban button (D4306): order-ops holds one capability, so this registers it once. */
  onModuleInit(): void {
    this.bans.register(this.banCheck);
  }
}
