import { CarriersPlugin } from '@cod/plugin-carriers';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ApplyParcelEventService } from './application/apply-parcel-event.service';
import { APPLY_PARCEL_EVENT_PROVIDERS } from './infrastructure/apply-parcel-event.providers';
import { ParcelEventsBootstrap } from './infrastructure/parcel-events-bootstrap';
import { TRACKING_ENTITIES } from './infrastructure/tracking-entities';

/** Tracking (P5.S2): the history of dispatched parcels. This module only wires the layers. */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    PlatformPartitionsPlugin,
    PlatformOutboxPlugin,
    OrderIntakePlugin,
    OrderOpsPlugin,
    CarriersPlugin,
  ],
  entities: TRACKING_ENTITIES,
  providers: [ParcelEventsBootstrap, ...APPLY_PARCEL_EVENT_PROVIDERS],
  exports: [ApplyParcelEventService],
  compatibility: '^3.8.0',
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Nest module only wires
export class TrackingPlugin {}
