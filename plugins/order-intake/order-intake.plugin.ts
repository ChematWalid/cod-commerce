import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ORDER_INTAKE_ENTITIES } from './infrastructure/order-intake-entities';

/**
 * Cash-on-delivery order intake (P3.S4): a buyer's signed store submit becomes one pending Vendure order, its
 * `cod_order` read-model row and one `order.placed` event; a held intake leaves an `intake_hold` row instead (D3411).
 * Tenancy scopes the read-model tables (ADR 0002). This module only wires the layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: ORDER_INTAKE_ENTITIES,
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its layers are wired through the decorator alone.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class OrderIntakePlugin {}
