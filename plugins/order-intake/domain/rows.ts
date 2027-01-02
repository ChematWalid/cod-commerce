import type {
  AcceptRisk,
  Attribution,
  HeldDevice,
  HoldReason,
  IntakeHoldReason,
  IntakeSignalFlag,
  OrderChannel,
  PayoutState,
  PublicOrderAccepted,
  PublicOrderDraft,
  ShippingPriceSource,
} from '@cod/shared';
import type { COD_ORDER_ITEM_KINDS, COD_ORDER_STATUSES } from './constants';

/*
 * The read-model rows as `application/` sees them (ADR 0009 §9, D3411, D3416): plain shapes with no TypeORM. Ids are
 * decimal strings (Postgres `bigint` and Vendure core ids alike); money is whole DZD.
 */

/** One of the {@link COD_ORDER_STATUSES}. */
export type CodOrderStatus = (typeof COD_ORDER_STATUSES)[number];

/** One of the {@link COD_ORDER_ITEM_KINDS}. */
export type CodOrderItemKind = (typeof COD_ORDER_ITEM_KINDS)[number];

/** One offer an order applied, as the quote token signed it (ADR 0004 `o`, D2445): the per-buyer usage source. */
export interface AppliedOfferRecord {
  readonly offerId: string;
  readonly code?: string;
}

/** The scope every read-model row carries (ADR 0002): the business, and the store the order was placed in. */
export interface ReadModelScope {
  readonly businessId: string;
  readonly storeId: string;
}

/** A `cod_order` row: one COD order, written in the transaction that places or changes it. */
export interface CodOrderRow extends ReadModelScope {
  readonly id: string;
  readonly orderId: string;
  /** `#00000001`; null only on a hold release path (P4.S5). */
  readonly orderNumber: string | null;
  readonly status: CodOrderStatus;
  readonly isSpam: boolean;
  /** `suspicious` when a flag rule matched at intake (D4605); null on a plain accept and on a released hold. */
  readonly riskLevel: AcceptRisk['level'] | null;
  /** Why it was flagged, `RULE:<ruleId>` per matched rule (D4610 g); null whenever `riskLevel` is. */
  readonly riskReasons: readonly string[] | null;
  readonly assigneeId: string | null;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly deliveryType: string;
  readonly phoneE164: string;
  readonly customerName: string;
  /** The address as the buyer typed it; null when none was given (#352), never the commune code standing in. */
  readonly address: string | null;
  /** The buyer's note for the delivery, as typed (at most `BUYER_NOTE_MAX`); null when none was given (#352). */
  readonly buyerNote: string | null;
  /** The overweight fee the order form showed the buyer, whole DZD (the draft's `overweightFeeShown`, #352). */
  readonly overweightFeeShown: number | null;
  readonly itemCount: number;
  readonly total: number;
  readonly discountTotal: number;
  readonly hasDiscount: boolean;
  readonly offerIds: readonly string[];
  readonly source: string;
  readonly channel: OrderChannel;
  readonly attribution: Attribution | null;
  readonly deviceId: string | null;
  readonly pageMs: number | null;
  readonly formMs: number | null;
  readonly fbp: string | null;
  readonly signals: readonly IntakeSignalFlag[];
  readonly carrierAccountId: string | null;
  readonly trackingStatus: string | null;
  /** The parcel's copies (P5.S1 D5119, P5.S2); absent on rows written before a dispatch reads them. */
  readonly trackingNumber?: string | null;
  readonly dispatchedAt?: Date | null;
  readonly rawTrackingStatus?: string | null;
  readonly trackingStatusSince?: Date | null;
  readonly lateSince?: Date | null;
  readonly payoutState?: PayoutState | null;
  readonly hasCourierNotes?: boolean;
  readonly labelStatusId?: string | null;
  readonly deliveredAt?: Date | null;
  readonly lastStatusAt: Date;
  readonly scheduledAt: Date | null;
  readonly createdAt: Date;
  readonly statusSince: Date;
  readonly searchText: string;
  /** The claimed quote token's hash (D3409); null for an order a merchant placed (D4108). */
  readonly quoteHash: string | null;
  /** The buyer's orders in the store before this one, read under the phone lock at intake (D2442, D3405). */
  readonly buyerOrdersBefore: number;
  readonly appliedOffers: readonly AppliedOfferRecord[];
  readonly shippingPriceSource?: ShippingPriceSource | null;
  readonly foundParcelOfOrderId?: string | null;
}

export type MadeFor = 'exchange' | 'foundParcel';

type OrderOrigin = { readonly [Key in 'exchangeOfOrderId' | 'foundParcelOfOrderId']: string | null };

export function madeForOf({ exchangeOfOrderId, foundParcelOfOrderId }: OrderOrigin): MadeFor | null {
  if (exchangeOfOrderId !== null) return 'exchange';
  return foundParcelOfOrderId === null ? null : 'foundParcel';
}

/**
 * A `cod_order_item` row: one ordered line at the price the order was placed at, with the token facts P4.S3 rebuilds
 * the order's cart from (#353). The token fields are null on rows recorded before they were kept.
 */
export interface CodOrderItemRow extends ReadModelScope {
  readonly id: string;
  readonly codOrderId: string;
  readonly variantId: string;
  /** The variant's product when the order was placed, for per-product lookups (P4.S5 duplicates, ADR 0016). */
  readonly productId: string | null;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalPrice: number;
  readonly offerIds: readonly string[];
  readonly kind: CodOrderItemKind | null;
  /** A cart or gift line's list price before line offers (`l[].originalPrice`); null on an add-on line. */
  readonly originalUnitPrice: number | null;
  /** On a gift line: the buy-x-get-y offer that gifted it (`l[].g`). */
  readonly giftOfferId: string | null;
  /** On an add-on line: the add-on offer it came from (`a[].offerId`). */
  readonly addonOfferId: string | null;
  /** On an add-on line: the cart variant it rides with (`a[].parentVariantId`), null for an any-order add-on. */
  readonly parentVariantId: string | null;
}

export interface CodOrderItemComponentRow extends ReadModelScope {
  readonly id: string;
  readonly itemId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly quantity: number;
  readonly listPrice: number;
  readonly shareTotal: number;
}

/**
 * One line of an edited order, as its `cod_order_item` row keeps it. Lines are a list, never keyed by variant: a gift
 * or add-on line sharing a cart line's variant stays its own row (`kind`, `giftOfferId`, `addonOfferId`).
 */
export type CodOrderEditItem = Omit<CodOrderItemRow, 'id' | 'codOrderId' | 'businessId' | 'storeId'>;

export type CodOrderNewItem = CodOrderEditItem & Pick<CodOrderItemRow, 'id'>;

/** The {@link CodOrderEditItem} columns of `item`, named one by one so a wider object writes or reads nothing else. */
export const editItemOf = (item: CodOrderEditItem): CodOrderEditItem => ({
  variantId: item.variantId,
  productId: item.productId,
  quantity: item.quantity,
  unitPrice: item.unitPrice,
  totalPrice: item.totalPrice,
  offerIds: [...item.offerIds],
  kind: item.kind,
  originalUnitPrice: item.originalUnitPrice,
  giftOfferId: item.giftOfferId,
  addonOfferId: item.addonOfferId,
  parentVariantId: item.parentVariantId,
});

/** An `order_counter` row: how many orders of one store sit in one status, for the tab counts. */
export interface OrderCounterRow extends ReadModelScope {
  readonly status: CodOrderStatus;
  readonly count: number;
}

/**
 * The parsed draft a hold keeps for the spam review: the phone in E.164, the Turnstile token (D3429) and the raw user
 * agent (D4516) dropped.
 */
export type HeldDraft = Omit<PublicOrderDraft, 'turnstileToken' | 'userAgent'>;

/** The params of a hold's reasons, by reason code (D4504). */
export type HoldReasonParams = Partial<Record<IntakeHoldReason, NonNullable<HoldReason['params']>>>;

/** An `intake_hold` row (D3411): a held intake, with no Vendure order, number or outbox row. */
export interface IntakeHoldRow extends ReadModelScope {
  readonly id: string;
  readonly quoteHash: string;
  readonly deviceId: string;
  readonly reasons: readonly IntakeHoldReason[];
  /** The facts behind `reasons` by code, e.g. `{JUNK_PHONE: {distinctDigits: 1}}` (D4504); null when none has any. */
  readonly reasonParams: HoldReasonParams | null;
  /** The device the spam engine weighed (D4516); null for a hold it did not weigh. */
  readonly device: HeldDevice | null;
  readonly signals: readonly IntakeSignalFlag[];
  readonly draft: HeldDraft;
  /** The held 201 exactly as sent, so a replay within the window returns it unchanged (D3409). */
  readonly answer: PublicOrderAccepted;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}
