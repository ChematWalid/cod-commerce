// The public entry of order-ops: only the server registers the plugin and checks its partitioned schema (P4.S1);
// another plugin's module injects `PRE_CONFIRM_CHECKS` to register a pre-confirm check (D4105, the P6.S1 stock check)
// and `ORDER_TIMELINE_WRITER` to append an order's assignment or edit rows (P4.S4); customers injects `ORDER_CANCELLER`
// to cancel a blocked buyer's unshipped orders (D4705).
export { OrderOpsPlugin } from './order-ops.plugin';
export { orderOpsProcess } from './infrastructure/vendure/order-ops-process';
export { acceptanceChangesSql } from './infrastructure/profit/acceptance-changes.sql';
export { ORDER_EVENT_SCHEMA } from './infrastructure/order-event-schema';
export {
  type OrderPreConfirmCheck,
  PRE_CONFIRM_CHECKS,
  type PreConfirmCheckRegistrar,
} from './infrastructure/pre-confirm-checks';
export { ORDER_TIMELINE_WRITER } from './application/order-timeline-writer';
// Returns' routes answer order-ops' refusals too, with the same statuses (P5.S3).
export { restStatusOf } from './api/error-mapping';
// Distribution's settings and rules writes go through the same business-wide gate as the order settings (P4.S4, D4401).
export { SettingsGate } from './api/settings-gate';
// Distribution's manual assign acts within the order actions' reach (orders.edit, D4401), records the actor and writes
// the order's activity row like an order action (P4.S4, D4416).
export { ActionStores } from './api/action-stores';
export { VendureAdministratorNames } from './infrastructure/detail/administrator-names.adapter';
// Returns writes the team's notes on a return as a comment of its order (P5.S3, D5304).
export { OrderCommentsService } from './application/order-comments.service';
export { administratorIdOf, SettingsActivityAdapter } from './infrastructure/settings-activity.adapter';
export { ORDER_CANCELLER, type OrderCanceller } from './application/order-canceller';
// Carriers moves an order through its fulfilment only here (P5.S1, D5111).
export {
  type DispatchOpening,
  type DispatchOrder,
  type OpenedOrder,
  ORDER_DISPATCH,
  type OrderDispatchPort,
  type ParcelActor,
  type ParcelMove,
  type ParcelMoveResult,
} from './application/dispatch/order-dispatch.port';
export {
  FOUND_PARCEL_ORDERS,
  type FoundExchange,
  type FoundExchangeRegistrar,
  type FoundExchanges,
  type FoundParcelOrder,
  type FoundParcelOrdersPort,
  type FoundParcelToOrder,
} from './application/dispatch/found-parcel-orders.port';
export { FOUND_EXCHANGE_REGISTRAR } from './infrastructure/vendure/found-exchange.registry';
export type { OrderTimelineEntry, OrderTimelineWriter } from './domain/ports/order-event-store.port';
export type { PreConfirmResult } from './domain/pre-confirm';
export { missingFieldsOf } from './domain/custom-fields/missing';
export type { ActionOrder as PreConfirmOrder } from './domain/ports/order-actions.port';
// Another plugin injects `BAN_CAPABILITY_REGISTRAR` and registers one `BanCapability` (D4306, #525): the buyers' ban standing
// on the orders list and page, and the detail page's `capabilities.ban`, are empty until customers does; a second registration throws.
export { BAN_CAPABILITY_REGISTRAR } from './infrastructure/detail/ban-capability.registry';
export type { BanCapability, BanCapabilityRegistrar, BuyerStandingView } from './domain/ports/order-detail.port';
// Tracking reads a business's Tracking labels (P5.S2).
export { LabelStatuses } from './infrastructure/label-statuses';
export { CarrierSilence } from './infrastructure/carrier-silence';
// Tracking's deliveries export runs on the orders export job (D5205) and registers the carrier names it writes.
export { type DeliveryExportAsk, OrderExports } from './api/order-exports';
export { ExportCarrierNames } from './infrastructure/export-carrier-names';
// Tracking's parcel label writes the phone as the export does (P5.S2).
export { nationalPhoneOf } from './domain/order-export';
// Returns places an exchange as a duplicate of the order it exchanges, and tells the detail page of an exchange whose
// return could not reopen (P5.S3).
export { DuplicateOrderService } from './application/duplicate-order.service';
export { EXCHANGE_CONFLICT_REGISTRAR } from './infrastructure/detail/exchange-conflict.registry';
export type { ExchangeConflictRegistrar, ExchangeConflicts } from './domain/ports/order-detail.port';
export { LIVE_PARCEL_REGISTRAR } from './infrastructure/live-parcel.registry';
export type { LiveParcelRegistrar, LiveParcels } from './domain/ports/live-parcels.port';
export { FULFILMENT_PLACES_REGISTRAR } from './infrastructure/fulfilment-places.registry';
export type {
  FulfilmentOrigin,
  FulfilmentPlaces,
  FulfilmentPlacesRegistrar,
  FulfilmentStore,
  LeavingGoods,
} from './domain/ports/fulfilment-places.port';
// Inventory tells a stock request sent again from another one under the same key.
export { bodyHashOf } from './application/idempotent-placement';
/** What nobody may call or set through Vendure's own Admin API: the server's operations gate reads both. */
export { GUARDED_VENDURE_FIELDS, REFUSED_VENDURE_MUTATIONS } from './domain/vendure-mutations';
