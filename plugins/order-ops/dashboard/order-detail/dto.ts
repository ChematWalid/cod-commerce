/** The Admin API's answers for the order page; a `DateTime` arrives as an ISO string, an unset field as `null`. */
import type { OrderDetailAcceptance, OrderExchange, PackedUnits } from '@cod/shared';

/** An order's place among exchanges, and the other order of one whose return could not reopen (R19). */
export interface OrderExchangeDto extends OrderExchange {
  readonly conflictWith: string | null;
}

export interface OrderDetailPackedItemDto {
  readonly variantId: string;
  readonly name: string | null;
  readonly sku: string | null;
  readonly quantity: number;
  readonly shareTotal: number;
  /** Units the buyer refused, of all the packs together; null when none was. */
  readonly refusedQuantity?: number | null;
}

export interface OrderDetailItemDto {
  readonly variantId: string;
  readonly productId: string | null;
  readonly name: string | null;
  readonly sku: string | null;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly lineTotal: number;
  /** Units the buyer refused; null when none was. */
  readonly refusedQuantity?: number | null;
  readonly originalUnitPrice: number | null;
  readonly kind: string;
  readonly contents: readonly PackedUnits[] | null;
  readonly components: readonly OrderDetailPackedItemDto[];
  readonly isPack: boolean;
}

/** An offer's discount (`offerId`, `code`) or a manual one (`id`, `note`, `actorId`, `createdAt`). */
export interface OrderDetailDiscountDto {
  readonly kind: string;
  readonly amount: number;
  readonly offerId: string | null;
  readonly code: string | null;
  readonly id: string | null;
  readonly note: string | null;
  readonly actorId: string | null;
  readonly createdAt: string | null;
}

export interface OrderDetailBuyerDto {
  readonly name: string;
  readonly phone: string | null;
  readonly wilayaCode: string;
  readonly communeOns: string;
  readonly communeName: { readonly name: string; readonly arabicName: string } | null;
  readonly address: string | null;
  readonly deliveryType: string;
  readonly note: string | null;
}

/** One change of the assignee; `how` and `reason` are the shared codes, read as text so an unknown one still parses. */
export interface AssignmentChangeDto {
  readonly at: string;
  readonly fromAssigneeId: string | null;
  readonly toAssigneeId: string | null;
  readonly how: string;
  readonly reason: string;
  readonly actorKind: string;
  readonly actorId: string | null;
}

/** How the order got its assignee, its reclaim hops and flag, and the latest changes, newest first. */
export interface AssignmentDto {
  readonly how: string | null;
  readonly reason: string | null;
  readonly ruleId: string | null;
  readonly hops: number;
  readonly flagged: boolean;
  readonly assignedAt: string | null;
  readonly history: readonly AssignmentChangeDto[];
}

export interface OrderDetailDto {
  readonly carrierAccountId: string | null;
  /** Null on an order that is no exchange and has none. */
  readonly exchange?: OrderExchangeDto | null;
  /** What staff recorded of a buyer who kept a part, or paid on a parcel that came back; null for neither. */
  readonly acceptance?: Readonly<OrderDetailAcceptance> | null;
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly createdAt: string;
  readonly status: string;
  readonly customStatus: { readonly id: string; readonly name: string; readonly color: string } | null;
  readonly isSpam: boolean;
  readonly scheduledAt: string | null;
  readonly confirmedAt: string | null;
  readonly pills: { readonly delivery: string; readonly payment: string };
  readonly items: readonly OrderDetailItemDto[];
  readonly totals: {
    readonly subtotal: number;
    readonly shipping: number;
    readonly shippingPriceSource: string;
    readonly discountTotal: number;
    readonly total: number;
    readonly itemCount: number;
    /** The cash really collected; null while the parcel is out and when it is the total. */
    readonly collected?: number | null;
  };
  readonly discounts: readonly OrderDetailDiscountDto[];
  readonly buyer: OrderDetailBuyerDto;
  /** The buyer's ban; `customerId` is set only for a viewer the server lets block. */
  readonly standing: {
    readonly isBanned: boolean;
    readonly banReason: string | null;
    readonly customerId: string | null;
  } | null;
  readonly assigneeId: string | null;
  readonly assignment: AssignmentDto;
  readonly source: { readonly channel: string; readonly source: string };
  readonly customFields: {
    readonly values: Readonly<Record<string, string | number>>;
    readonly missingFields: readonly string[];
  };
  readonly people: readonly { readonly id: string; readonly name: string }[];
  readonly allowedActions: readonly string[];
  readonly editable: boolean;
  readonly editReach: string;
  readonly paymentEditable: boolean;
  readonly capabilities: { readonly ban: boolean };
}

/** One stage of `statusHistory`: when it began, its status and its length in milliseconds. */
export interface StatusStageDto {
  readonly date: string;
  readonly status: string;
  readonly duration: number;
}

export interface TimelineEventDto {
  readonly at: string;
  readonly kind: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly actorKind: string;
  readonly actorId: string | null;
  readonly changedFields: readonly string[];
  readonly diff: {
    readonly totalBefore: number;
    readonly totalAfter: number;
    readonly contentsChanged: readonly string[];
  } | null;
  /** The other order of a merge, on the row that links the two; null on every other row. */
  readonly mergedWith: string | null;
  /** The other order of an exchange, and what its row warns of; null on every other row. */
  readonly exchangeWith?: string | null;
  readonly exchangeCode?: string | null;
  /** What happened to a return; null on every other row. */
  readonly returnState?: string | null;
}

export interface OrderTimelineDto {
  readonly statusHistory: readonly StatusStageDto[];
  readonly events: readonly TimelineEventDto[];
}

export interface OrderCommentDto {
  readonly id: string;
  readonly body: string;
  readonly authorId: string;
  readonly createdAt: string;
}

export interface ClientHistoryDto {
  readonly orders: number;
  readonly delivered: number;
  readonly returned: number;
  readonly cancelled: number;
}

export interface CustomFieldDefinitionDto {
  readonly key: string;
  readonly label: { readonly ar: string; readonly en: string };
  readonly kind: string;
  readonly options: readonly string[] | null;
  readonly required: boolean;
  readonly active: boolean;
  readonly sortOrder: number;
}

/** One upsell row (`kind`: now, tier or free_delivery); `delta` is `total` minus the stored total, whole DZD. */
export interface OfferOptionDto {
  readonly kind: string;
  readonly quantity: number;
  readonly total: number;
  readonly delta: number;
  readonly closest: boolean;
  readonly freeDelivery: boolean;
}

/** `codOrderOfferOptions`: the order now, the options above it, and why there are none (`unavailable`). */
export interface OfferOptionsDto {
  readonly now: OfferOptionDto;
  readonly options: readonly OfferOptionDto[];
  readonly unavailable: string | null;
}
