import type { IntakeSignalFlag, OrderChannel, PublicOrderDraft } from '@cod/shared';
import { discountTotalOf, orderLinesOf } from './accepted-answer';
import { STOREFRONT_ORDER_SOURCE } from './constants';
import type { IntakeScope, TokenAddonLine, TokenCartLine, VerifiedQuoteToken } from './intake';
import type { CodOrderItemRow, CodOrderRow } from './rows';

/** A `cod_order` row before the store gives it an id. */
export type NewCodOrderRow = Omit<CodOrderRow, 'id'>;
/** A `cod_order_item` row before the store gives it an id and its order's. */
export type NewCodOrderItemRow = Omit<CodOrderItemRow, 'id' | 'codOrderId'>;

/** A placed order to record: the read-model row and its lines (ADR 0009 §9). */
export interface NewCodOrder {
  readonly order: NewCodOrderRow;
  readonly items: readonly NewCodOrderItemRow[];
}

/** What the read model is built from: the placed Vendure order, its number, the token and the request. */
export interface CodOrderSource {
  readonly scope: IntakeScope;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly quoteHash: string;
  readonly token: VerifiedQuoteToken;
  readonly draft: PublicOrderDraft;
  readonly channel: OrderChannel;
  readonly signals: readonly IntakeSignalFlag[];
  readonly buyerOrdersBefore: number;
  readonly receivedAt: Date;
}

/** The words a merchant search matches: the number, the buyer's name and phone, lower-cased. */
const searchTextOf = (source: CodOrderSource): string =>
  [source.orderNumber, source.draft.orderClient.name, source.draft.orderClient.phone].join(' ').toLowerCase();

/** Who receives the parcel, where and how, as the buyer typed it (D3416); no address or note stays null (#352). */
const buyerFactsOf = ({ orderClient, stopdesk, overweightFeeShown }: PublicOrderDraft) => ({
  wilayaCode: orderClient.provinceCode,
  communeOns: Number(orderClient.townOns),
  deliveryType: stopdesk ? 'stopdesk' : 'home',
  phoneE164: orderClient.phone,
  customerName: orderClient.name,
  address: orderClient.address ?? null,
  buyerNote: orderClient.note ?? null,
  overweightFeeShown,
});

/** The read-model row of a placed order: its totals are the token's, its buyer facts the draft's (D3416). */
function orderRowOf(source: CodOrderSource): NewCodOrderRow {
  const { draft, token, receivedAt } = source;
  const discountTotal = discountTotalOf(token);
  return {
    ...source.scope,
    orderId: source.orderId,
    orderNumber: source.orderNumber,
    status: 'Pending',
    isSpam: false,
    assigneeId: null,
    ...buyerFactsOf(draft),
    itemCount: orderLinesOf(token).reduce((sum, line) => sum + line.quantity, 0),
    total: token.total,
    discountTotal,
    hasDiscount: token.applied.length > 0,
    offerIds: [...new Set(token.applied.map((use) => use.offerId))],
    source: STOREFRONT_ORDER_SOURCE,
    channel: source.channel,
    attribution: draft.attribution ?? null,
    deviceId: draft.deviceId,
    pageMs: draft.pageMs,
    formMs: draft.formMs,
    fbp: draft.fbp ?? null,
    signals: [...source.signals],
    carrierAccountId: null,
    trackingStatus: null,
    lastStatusAt: receivedAt,
    scheduledAt: null,
    createdAt: receivedAt,
    statusSince: receivedAt,
    searchText: searchTextOf(source),
    quoteHash: source.quoteHash,
    buyerOrdersBefore: source.buyerOrdersBefore,
    appliedOffers: [...token.applied],
  };
}

/** The columns every line row shares: the scope, the variant, the quantity at the signed price and its offers. */
function lineRowOf(scope: IntakeScope, line: TokenCartLine | TokenAddonLine) {
  return {
    ...scope,
    variantId: line.variantId,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    totalPrice: line.unitPrice * line.quantity,
    offerIds: [...line.offerIds],
  };
}

/** A cart line `l[]` as a row: a gift line when an offer gifted it (`g`), with its list price before line offers. */
const cartItemOf = (scope: IntakeScope, line: TokenCartLine): NewCodOrderItemRow => ({
  ...lineRowOf(scope, line),
  kind: line.giftOfferId === undefined ? 'cart' : 'gift',
  originalUnitPrice: line.originalPrice,
  giftOfferId: line.giftOfferId ?? null,
  addonOfferId: null,
  parentVariantId: null,
});

/** An add-on line `a[]` as a row: its add-on offer and the cart variant it rides with; the token signs no list price. */
const addonItemOf = (scope: IntakeScope, line: TokenAddonLine): NewCodOrderItemRow => ({
  ...lineRowOf(scope, line),
  kind: 'addon',
  originalUnitPrice: null,
  giftOfferId: null,
  addonOfferId: line.addon.offerId,
  parentVariantId: line.addon.parentVariantId,
});

/**
 * The read model of a placed order: the `cod_order` row and one `cod_order_item` per token line, cart lines then
 * add-ons, each keeping what P4.S3 rebuilds the order's cart from (#353).
 */
export function newCodOrderOf(source: CodOrderSource): NewCodOrder {
  const { scope, token } = source;
  return {
    order: orderRowOf(source),
    items: [
      ...token.lines.map((line) => cartItemOf(scope, line)),
      ...token.addons.map((line) => addonItemOf(scope, line)),
    ],
  };
}
