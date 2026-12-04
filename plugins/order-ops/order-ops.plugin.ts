import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ORDER_OPS_ENTITIES } from './infrastructure/order-ops-entities';
import { ORDER_OPS_PROVIDERS } from './infrastructure/order-ops.providers';
import { configureOrderOpsProcess } from './infrastructure/vendure/order-ops-process';

/**
 * The COD order lifecycle after intake (P4.S1): legal transitions on top of order intake's process, status history
 * and the merchant order actions. Registered after OrderIntakePlugin, whose `cod_order` read model it projects onto
 * through the intake entry (D4100). Its own tables are the business's cancel reasons, custom statuses and order
 * settings, the order comments and the monthly-partitioned `order_event` timeline (D4103). Each status change writes
 * its timeline row and its outbox events (D4104) in the transition's transaction. This module only wires the layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformPartitionsPlugin, PlatformOutboxPlugin, OrderIntakePlugin],
  entities: ORDER_OPS_ENTITIES,
  providers: ORDER_OPS_PROVIDERS,
  configuration: configureOrderOpsProcess,
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class OrderOpsPlugin {}
