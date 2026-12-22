import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ParcelEventsBootstrap } from './infrastructure/parcel-events-bootstrap';
import { TRACKING_ENTITIES } from './infrastructure/tracking-entities';

/** Tracking (P5.S2): the history of dispatched parcels. This module only wires the layers. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformPartitionsPlugin, OrderOpsPlugin],
  entities: TRACKING_ENTITIES,
  providers: [ParcelEventsBootstrap],
  compatibility: '^3.8.0',
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Nest module only wires
export class TrackingPlugin {}
