// The public entry of tracking (P5.S2): the server registers the plugin and checks its partitioned schema.
export { TrackingPlugin } from './tracking.plugin';
export { ApplyParcelEventService } from './application/apply-parcel-event.service';
export type { ParcelEventInput } from './domain/ports/apply-parcel-event.port';
export { PARCEL_EVENT_SCHEMA } from './infrastructure/parcel-event-schema';
