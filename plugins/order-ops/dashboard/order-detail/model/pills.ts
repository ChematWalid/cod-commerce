import type { StatusColor } from '@cod/shared';

/** A pill: the colour name (a theme token, `COLOR_SWATCH_CLASSES`) of its dot and the catalogue id of its words (colour is never the only signal). */
export interface PillStyle {
  readonly tone: StatusColor;
  readonly labelId: string;
}

/** The look of each order status; an unknown status reads as the first, neutral one. */
export const STATUS_PILLS: Readonly<Record<string, PillStyle>> = {
  pending: { tone: 'amber', labelId: 'order-ops.status-pending' },
  confirmed: { tone: 'blue', labelId: 'order-ops.status-confirmed' },
  scheduled: { tone: 'purple', labelId: 'order-ops.status-scheduled' },
  canceled: { tone: 'red', labelId: 'order-ops.status-canceled' },
  abandoned: { tone: 'gray', labelId: 'order-ops.status-abandoned' },
  dispatched: { tone: 'teal', labelId: 'order-ops.status-dispatched' },
  delivered: { tone: 'green', labelId: 'order-ops.status-delivered' },
  returned: { tone: 'orange', labelId: 'order-ops.status-returned' },
};

/** Where the parcel is (the server's delivery pill names). */
export const DELIVERY_PILLS: Readonly<Record<string, PillStyle>> = {
  not_shipped: { tone: 'gray', labelId: 'order-ops.delivery-not-shipped' },
  in_transit: { tone: 'teal', labelId: 'order-ops.delivery-in-transit' },
  partially_delivered: { tone: 'amber', labelId: 'order-ops.delivery-partially-delivered' },
  delivered: { tone: 'green', labelId: 'order-ops.delivery-delivered' },
  returned: { tone: 'orange', labelId: 'order-ops.delivery-returned' },
  canceled: { tone: 'red', labelId: 'order-ops.delivery-canceled' },
  // With a live parcel the server names its tracking status instead (issue 625); worded as the shipment card words it.
  'awaiting-validation': { tone: 'gray', labelId: 'order-ops.tracking-awaiting-validation' },
  'to-desk': { tone: 'blue', labelId: 'order-ops.tracking-to-desk' },
  'in-desk': { tone: 'blue', labelId: 'order-ops.tracking-in-desk' },
  'in-transit': { tone: 'teal', labelId: 'order-ops.tracking-in-transit' },
  'arrived-at-province': { tone: 'teal', labelId: 'order-ops.tracking-arrived-at-province' },
  'out-for-delivery': { tone: 'teal', labelId: 'order-ops.tracking-out-for-delivery' },
  suspended: { tone: 'amber', labelId: 'order-ops.tracking-suspended' },
  'delivery-failed': { tone: 'red', labelId: 'order-ops.tracking-delivery-failed' },
  returning: { tone: 'orange', labelId: 'order-ops.tracking-returning' },
  lost: { tone: 'red', labelId: 'order-ops.tracking-lost' },
};

/** Where the cash is (the server's payment pill names). */
export const PAYMENT_PILLS: Readonly<Record<string, PillStyle>> = {
  pending: { tone: 'amber', labelId: 'order-ops.payment-pending' },
  partially_collected: { tone: 'blue', labelId: 'order-ops.payment-partially-collected' },
  collected: { tone: 'green', labelId: 'order-ops.payment-collected' },
  not_due: { tone: 'gray', labelId: 'order-ops.payment-not-due' },
};

/** The flag an order marked as spam carries. */
export const SPAM_PILL: PillStyle = { tone: 'red', labelId: 'order-ops.detail-spam-flag' };

const FALLBACK_PILL: PillStyle = { tone: 'gray', labelId: 'order-ops.status-unknown' };

/** The pill of `name` in `table`, or the neutral fallback for a name this dashboard does not know yet. */
export const pillOf = (table: Readonly<Record<string, PillStyle>>, name: string): PillStyle =>
  Object.hasOwn(table, name) ? (table[name] ?? FALLBACK_PILL) : FALLBACK_PILL;
