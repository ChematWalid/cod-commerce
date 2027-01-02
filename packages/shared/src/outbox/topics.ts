import { DOMAIN_EVENT_NAMES } from '../events/domain-event-names';

/** The topics an outbox event may carry (ADR 0016 section 1). A new topic is a new entry here, never a free string. */
export const OUTBOX_TOPICS = [
  'order.placed',
  'order.confirmed',
  'order.delivered',
  'order.returned',
  'parcel.status_changed',
  'product.changed',
  'salary.paid',
  'offer.applied',
  'platform.demo',
  'collection.changed',
  'store.changed',
  'order.status_changed',
  'order.canceled',
  'order.scheduled',
  'order.restored',
  'device.trusted',
  'customer.banned',
  'customer.unbanned',
  'spam.daily-summary',
  'order.edited',
  'order.contact_edited',
  'order.assignment_flagged',
  'order.dispatched',
  DOMAIN_EVENT_NAMES.ReturnProcessed,
  DOMAIN_EVENT_NAMES.StockMovementRecorded,
  DOMAIN_EVENT_NAMES.OrderFulfilmentChanged,
  DOMAIN_EVENT_NAMES.ParcelEndCorrected,
  DOMAIN_EVENT_NAMES.ReturnReversed,
  DOMAIN_EVENT_NAMES.OrderAcceptanceChanged,
  DOMAIN_EVENT_NAMES.ReturnStandingChanged,
  DOMAIN_EVENT_NAMES.ReturnMissingSettled,
  DOMAIN_EVENT_NAMES.StorefrontRowsChanged,
  DOMAIN_EVENT_NAMES.DeliveryPricesChanged,
] as const;

/** One of {@link OUTBOX_TOPICS}. */
export type OutboxTopic = (typeof OUTBOX_TOPICS)[number];

/** True when `value` is a topic of the registry. */
export function isOutboxTopic(value: string): value is OutboxTopic {
  return (OUTBOX_TOPICS as readonly string[]).includes(value);
}
