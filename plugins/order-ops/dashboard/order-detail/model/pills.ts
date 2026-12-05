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
