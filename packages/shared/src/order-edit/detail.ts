import type { PackedUnits } from '../pricing/pack-contents';
import type { AssignmentHow, AssignmentReason } from '../distribution/constants';
import type { OrderActorKind } from '../events/order-status';
import type { Attribution, OrderChannel } from '../intake';
import type { OrderStatus } from '../statuses/order-statuses';
import type { OrderExchange } from '../returns/exchange';
import type { StatusColor } from '../orders/status-colors';
import type { TrackingStatus } from '../statuses/tracking-statuses';
import type { SpamBlockReason } from '../spam/contracts';
import type { CustomFieldValues } from './custom-fields';
import type { ShippingPriceSource } from './edit';

/**
 * A buyer phone's ban as an order list row or page shows it (#525): read from the customers' record of the order's own
 * business, and present only for a viewer who may learn a standing (D4718).
 */
export interface OrderBuyerStanding {
  isBanned: boolean;
  banReason: SpamBlockReason | null;
}

/** The detail page's standing; `customerId` names the record the Ban button blocks, set only for a viewer who may block. */
export interface OrderDetailStanding extends OrderBuyerStanding {
  customerId: string | null;
}

/** What the order detail page may offer beyond the order's own state; the server decides (D4306, ADR 0017). */
export interface OrderDetailCapabilities {
  ban: boolean;
}

/**
 * The actions the detail page may list (D4308), computed by the server from the order's state, the caller's
 * permissions on its store and the order's facts.
 */
export const ORDER_DETAIL_ACTIONS = [
  'confirm',
  'cancel',
  'restore',
  'schedule',
  'unschedule',
  'set_custom_status',
  'mark_spam',
  'unmark_spam',
  'trust_device',
  'duplicate',
  'exchange',
  'edit',
  'edit_items',
  'discount',
  'assign',
  'dispatch',
  'record_acceptance',
  'correct_acceptance',
] as const;

/** One of the {@link ORDER_DETAIL_ACTIONS}. */
export type OrderDetailAction = (typeof ORDER_DETAIL_ACTIONS)[number];

/** Where the parcel is: an i18n key the dashboard translates, never prose. */
export const DELIVERY_PILLS = [
  'not_shipped',
  'in_transit',
  'partially_delivered',
  'delivered',
  'returned',
  'canceled',
] as const;
/** One of the {@link DELIVERY_PILLS}. */
export type DeliveryPill = (typeof DELIVERY_PILLS)[number];

/** Where the cash is (cash on delivery): an i18n key. */
export const PAYMENT_PILLS = ['pending', 'partially_collected', 'collected', 'not_due'] as const;
/** One of the {@link PAYMENT_PILLS}. */
export type PaymentPill = (typeof PAYMENT_PILLS)[number];

/** How far an edit may reach (see order-ops' `editReachOf`). */
export type OrderEditReach = 'all' | 'contact' | 'note-only';

/** One product of a pack: `quantity` is what ONE pack holds, `shareTotal` its part of the line's total. */
export interface OrderDetailPackedItem {
  variantId: string;
  productId: string;
  name: string | null;
  sku: string | null;
  quantity: number;
  shareTotal: number;
  /** Units the buyer refused, of all the packs together; absent when none was. */
  refusedQuantity?: number;
}

/** One line of an order at the price it was placed at (whole DZD); `name` is null when the variant is gone. */
export interface OrderDetailItem {
  variantId: string;
  productId: string | null;
  name: string | null;
  sku: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** Units the buyer refused; absent when none was. A pack tells it on its products. */
  refusedQuantity?: number;
  /** The price before any offer; null on a line recorded before it was kept. */
  originalUnitPrice: number | null;
  kind: 'cart' | 'gift' | 'addon';
  /** What is in one pack; null for no pack, or a pack sold before it was recorded. */
  contents: PackedUnits[] | null;
  components: OrderDetailPackedItem[];
  /** Also true of a pack sold before its contents were kept, while the catalogue still has it. */
  isPack: boolean;
}

/** A discount line: an offer's order discount, or a manual row an agent added (D4303). */
export type OrderDetailDiscount =
  | { kind: 'offer'; offerId: string; code: string | null; amount: number }
  | { kind: 'manual'; id: string; amount: number; note: string; actorId: string; createdAt: Date };

/** The money of an order, whole DZD: `total = subtotal − discountTotal + shipping`. */
export interface OrderDetailTotals {
  subtotal: number;
  shipping: number;
  shippingPriceSource: ShippingPriceSource;
  discountTotal: number;
  total: number;
  itemCount: number;
  /** The cash really collected; absent while the parcel is out and when it is the total. */
  collected?: number;
}

/** A place as the geo directory names it, in the two scripts the dashboard shows (Latin, Arabic). */
export interface PlaceName {
  name: string;
  arabicName: string;
}

/** The buyer; `phone` is null for a masked order (quota, P9.S1); `communeName` is null when geo does not know the code. */
export interface OrderDetailBuyer {
  name: string;
  phone: string | null;
  wilayaCode: string;
  communeOns: string;
  communeName: PlaceName | null;
  address: string | null;
  deliveryType: 'home' | 'stopdesk';
  note: string | null;
}

/** An administrator named on the page (a comment's author, a discount's actor, an assignee or who assigned). */
export interface OrderDetailPerson {
  id: string;
  name: string;
}

/** One change of the order's assignee as its timeline keeps it (D4404); ids are administrator ids. */
export interface OrderDetailAssignmentChange {
  at: Date;
  fromAssigneeId: string | null;
  toAssigneeId: string | null;
  how: AssignmentHow;
  reason: AssignmentReason;
  /** The staff member who made a manual change; `system` rows have no actor. */
  actorKind: OrderActorKind;
  actorId: string | null;
}

/**
 * How the order got its current assignee (D4404, D4418): the latest change's `how`/`reason`/`ruleId` (null before
 * any), the reclaim hops and flag, and the latest changes, newest first.
 */
export interface OrderDetailAssignment {
  how: AssignmentHow | null;
  reason: AssignmentReason | null;
  ruleId: string | null;
  hops: number;
  flagged: boolean;
  assignedAt: Date | null;
  history: OrderDetailAssignmentChange[];
}

/** An order's exchange as its page shows it, on the exchange and on the order it exchanges. */
export interface OrderDetailExchange extends OrderExchange {
  /**
   * The other order of an exchange that was delivered while its return could not reopen (P5.S3, R19): goods may be
   * counted twice, so staff check them by hand. Null when all is well.
   */
  conflictWith: string | null;
}

export interface OrderDetailLinkedOrder {
  id: string;
  orderNumber: string | null;
}

/** A parcel an order could no longer follow, which became an order of its own: shown on both. */
export interface OrderDetailFoundParcel {
  /** Set on an order made for a found parcel. */
  firstOrder: OrderDetailLinkedOrder | null;
  madeOrders: OrderDetailLinkedOrder[];
}

/** What staff recorded once the parcel ended: the buyer kept only a part of it, or what they paid on one that came back. */
export interface OrderDetailAcceptance {
  acceptanceId: string;
  kind: 'partly-accepted' | 'kept-everything' | 'paid-on-return' | 'back-unpaid';
  cash: number;
}

/** `GET /orders/:id/detail` (D4308): the order page's shell in one round trip. */
export interface OrderDetail {
  id: string;
  storeId: string;
  orderNumber: string | null;
  createdAt: Date;
  status: OrderStatus;
  customStatus: { id: string; name: string; color: StatusColor } | null;
  isSpam: boolean;
  scheduledAt: Date | null;
  confirmedAt: Date | null;
  cancelReasonId: string | null;
  /** `delivery` is the live parcel's tracking status when there is one (issue 625). */
  pills: { delivery: DeliveryPill | TrackingStatus; payment: PaymentPill };
  items: OrderDetailItem[];
  totals: OrderDetailTotals;
  discounts: OrderDetailDiscount[];
  buyer: OrderDetailBuyer;
  /** The buyer's ban standing; null when none is registered or the viewer may not learn it. */
  standing: OrderDetailStanding | null;
  /** The administrator the order is assigned to; null for none. */
  assigneeId: string | null;
  assignment: OrderDetailAssignment;
  /** The carrier account chosen for the order; it may no longer exist. */
  carrierAccountId: string | null;
  /** Absent on an order that is no exchange and has none. */
  exchange?: OrderDetailExchange;
  foundParcel?: OrderDetailFoundParcel;
  acceptance: OrderDetailAcceptance | null;
  source: { channel: OrderChannel; source: string; attribution: Attribution | null };
  customFields: { values: CustomFieldValues; missingFields: string[] };
  /** The names of the live comments' authors, the manual discounts' actors and the people of the assignment. */
  people: OrderDetailPerson[];
  allowedActions: OrderDetailAction[];
  editable: boolean;
  editReach: OrderEditReach;
  /** Nobody has said yet whether its parcel was sent: items, delivery and a cancel wait for that answer (D6143). */
  awaitsParcelAnswer: boolean;
  /** Whether the payment can still follow a price change; a settled one locks every edit. */
  paymentEditable: boolean;
  capabilities: OrderDetailCapabilities;
}
