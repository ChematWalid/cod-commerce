// The public entry of tracking (P5.S2): the server registers the plugin and checks its partitioned schema.
export { TrackingPlugin } from './tracking.plugin';
export { ApplyParcelEventService } from './application/apply-parcel-event.service';
// A carrier plugin hands what its webhook reports to `CarrierEventsService` (P5.S4).
export { CarrierEventsService } from './application/carrier-events.service';
export { ParcelEndIds } from './application/parcel-end-ids.service';
export { CORRECTED_RETURNS_REGISTRAR, type CorrectedReturnsRegistrar } from './domain/ports/corrected-returns.port';
export {
  CORRECTED_STOCK_REGISTRAR,
  type CorrectedStock,
  type CorrectedStockRegistrar,
} from './domain/ports/corrected-stock.port';
export { RegisteredCorrectedStock } from './infrastructure/corrected-stock.registry';
export { UnknownParcelEndError } from './domain/errors';
export type { ParcelEventInput } from './domain/ports/apply-parcel-event.port';
export { endChangesSql } from './infrastructure/profit/end-changes.sql';
export { PARCEL_EVENT_SCHEMA } from './infrastructure/parcel-event-schema';
export { PAGE_TEST_ID as TRACKING_PAGE_TEST_ID } from './dashboard/constants';
