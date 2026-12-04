import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { configureOrderOpsProcess } from './infrastructure/vendure/order-ops-process';

/**
 * The COD order lifecycle after intake (P4.S1): legal transitions on top of order intake's process, status history
 * and the merchant order actions. Registered after OrderIntakePlugin, whose `cod_order` read model it projects onto
 * through the intake entry (D4100). This module only wires the layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule],
  configuration: configureOrderOpsProcess,
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class OrderOpsPlugin {}
