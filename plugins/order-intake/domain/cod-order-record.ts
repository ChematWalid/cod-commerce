import type { IntakeSignalFlag, OrderChannel, PublicOrderDraft } from '@cod/shared';
import { discountTotalOf, orderLinesOf } from './accepted-answer';
import { STOREFRONT_ORDER_SOURCE } from './constants';
import type { IntakeScope, VerifiedQuoteToken } from './intake';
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
    wilayaCode: draft.orderClient.provinceCode,
    communeOns: Number(draft.orderClient.townOns),
    deliveryType: draft.stopdesk ? 'stopdesk' : 'home',
    phoneE164: draft.orderClient.phone,
    customerName: draft.orderClient.name,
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

/** The read model of a placed order: the `cod_order` row and one `cod_order_item` per token line. */
export function newCodOrderOf(source: CodOrderSource): NewCodOrder {
  return {
    order: orderRowOf(source),
    items: orderLinesOf(source.token).map((line) => ({
      ...source.scope,
      variantId: line.variantId,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      totalPrice: line.unitPrice * line.quantity,
      offerIds: [...line.offerIds],
    })),
  };
}
