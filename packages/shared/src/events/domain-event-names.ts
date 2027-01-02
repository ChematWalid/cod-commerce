/**
 * Names of the domain events plugins exchange, formatted `aggregate.event-name`.
 *
 * @remarks Stub — owner: the session that first publishes each event adds it here.
 */
export const DOMAIN_EVENT_NAMES = {
  OrderPlaced: 'order.placed',
  ParcelStatusChanged: 'parcel.status-changed',
  OrderDelivered: 'order.delivered',
  OrderReturned: 'order.returned',
  ReturnProcessed: 'return.processed',
  ReturnReversed: 'return.reversed',
  ParcelEndCorrected: 'parcel.end_corrected',
  DeviceTrusted: 'device.trusted',
  SalaryPaid: 'salary.paid',
  ProductChanged: 'product.changed',
  CollectionChanged: 'collection.changed',
  OfferApplied: 'offer.applied',
  StoreChanged: 'store.changed',
  CustomerBanned: 'customer.banned',
  CustomerUnbanned: 'customer.unbanned',
  SpamDailySummary: 'spam.daily-summary',
  StockMovementRecorded: 'stock.movement_recorded',
  OrderFulfilmentChanged: 'order.fulfilment_changed',
  OrderAcceptanceChanged: 'order.acceptance_changed',
  ReturnStandingChanged: 'return.standing_changed',
  ReturnMissingSettled: 'return.missing_settled',
  StorefrontRowsChanged: 'storefront.rows_changed',
  DeliveryPricesChanged: 'delivery.prices_changed',
} as const;

/** One of the {@link DOMAIN_EVENT_NAMES} values. */
export type DomainEventName = (typeof DOMAIN_EVENT_NAMES)[keyof typeof DOMAIN_EVENT_NAMES];
