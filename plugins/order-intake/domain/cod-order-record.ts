import type { AcceptRisk, HoldReason, IntakeSignalFlag, OrderChannel, PublicOrderDraft } from '@cod/shared';
import { discountTotalOf, orderLinesOf } from './accepted-answer';
import type { IntakeScope, TokenAddonLine, TokenCartLine, VerifiedQuoteToken } from './intake';
import type { ProductIdsByVariant } from './order-build';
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

/**
 * What a placement keeps of its draft: the buyer and the delivery, and the storefront form's client facts, which are
 * null on an order a merchant placed (D4110).
 */
export type PlacedDraft = Pick<
  PublicOrderDraft,
  'orderClient' | 'stopdesk' | 'overweightFeeShown' | 'attribution' | 'fbp'
> & {
  readonly deviceId: string | null;
  readonly pageMs: number | null;
  readonly formMs: number | null;
};

/** What the read model is built from: the placed Vendure order, its number, the token and the request. */
export interface CodOrderSource {
  readonly scope: IntakeScope;
  readonly orderId: string;
  readonly orderNumber: string;
  /** Null for a merchant's order, which claims no quote token (D4108). */
  readonly quoteHash: string | null;
  readonly token: VerifiedQuoteToken;
  readonly draft: PlacedDraft;
  readonly channel: OrderChannel;
  readonly signals: readonly IntakeSignalFlag[];
  readonly buyerOrdersBefore: number;
  readonly receivedAt: Date;
  /** The product of each variant, as the built Vendure order holds it. */
  readonly productIds: ProductIdsByVariant;
  /** The gate's suspicious flag (D4605); absent on a plain accept and on a released hold. */
  readonly risk?: AcceptRisk | undefined;
}

/** A flag's reasons as stored: `RULE:<ruleId>` for a rule (D4610 g), the bare code for any other reason. */
export const riskReasonsOf = (reasons: readonly HoldReason[]): string[] =>
  reasons.map(({ code, params }) => (params?.['ruleId'] === undefined ? code : `${code}:${String(params['ruleId'])}`));

/** The words a merchant search matches: the number, the buyer's name and phone, lower-cased. */
export const searchTextOf = (orderNumber: string | null, name: string, phoneE164: string): string =>
  [orderNumber ?? '', name, phoneE164].join(' ').toLowerCase();

/** Who receives the parcel, where and how, as the buyer typed it (D3416); no address or note stays null (#352). */
const buyerFactsOf = ({ orderClient, stopdesk, overweightFeeShown }: PlacedDraft) => ({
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
    riskLevel: source.risk?.level ?? null,
    riskReasons: source.risk === undefined ? null : riskReasonsOf(source.risk.reasons),
    assigneeId: null,
    ...buyerFactsOf(draft),
    itemCount: orderLinesOf(token).reduce((sum, line) => sum + line.quantity, 0),
    total: token.total,
    discountTotal,
    hasDiscount: token.applied.length > 0,
    offerIds: [...new Set(token.applied.map((use) => use.offerId))],
    // The source is the channel that placed it: the storefront submit, or a merchant's dashboard (D4110).
    source: source.channel,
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
    searchText: searchTextOf(source.orderNumber, draft.orderClient.name, draft.orderClient.phone),
    quoteHash: source.quoteHash,
    buyerOrdersBefore: source.buyerOrdersBefore,
    appliedOffers: [...token.applied],
  };
}

/** What every line row is built in: the order's scope and its variants' products. */
interface LineContext {
  readonly scope: IntakeScope;
  readonly productIds: ProductIdsByVariant;
}

/** The columns every line row shares: the scope, the variant and its product, the quantity at the signed price. */
function lineRowOf({ scope, productIds }: LineContext, line: TokenCartLine | TokenAddonLine) {
  return {
    ...scope,
    variantId: line.variantId,
    productId: productIds[line.variantId] ?? null,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    totalPrice: line.unitPrice * line.quantity,
    offerIds: [...line.offerIds],
  };
}

/** A cart line `l[]` as a row: a gift line when an offer gifted it (`g`), with its list price before line offers. */
const cartItemOf = (context: LineContext, line: TokenCartLine): NewCodOrderItemRow => ({
  ...lineRowOf(context, line),
  kind: line.giftOfferId === undefined ? 'cart' : 'gift',
  originalUnitPrice: line.originalPrice,
  giftOfferId: line.giftOfferId ?? null,
  addonOfferId: null,
  parentVariantId: null,
});

/** An add-on line `a[]` as a row: its add-on offer and the cart variant it rides with; the token signs no list price. */
const addonItemOf = (context: LineContext, line: TokenAddonLine): NewCodOrderItemRow => ({
  ...lineRowOf(context, line),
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
  const { scope, token, productIds } = source;
  const context = { scope, productIds };
  return {
    order: orderRowOf(source),
    items: [
      ...token.lines.map((line) => cartItemOf(context, line)),
      ...token.addons.map((line) => addonItemOf(context, line)),
    ],
  };
}
