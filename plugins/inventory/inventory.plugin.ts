import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { INVENTORY_ENTITIES } from './infrastructure/inventory-entities';
import { InventoryMovementPartitions } from './infrastructure/inventory-movement-partitions';
import { MOVEMENT_RECORDER_PROVIDERS } from './infrastructure/movement-recorder.providers';

@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, OrderIntakePlugin, PlatformOutboxPlugin, PlatformPartitionsPlugin],
  entities: INVENTORY_ENTITIES,
  providers: [InventoryMovementPartitions, ...MOVEMENT_RECORDER_PROVIDERS],
  compatibility: '^3.8.0',
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is a decorated class
export class InventoryPlugin {}
