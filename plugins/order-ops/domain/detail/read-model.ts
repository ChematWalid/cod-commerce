import {
  TRACKING_STATUSES,
  type CodOrderState,
  type DeliveryPill,
  type OrderDetail,
  type OrderDetailAcceptance,
  OrderDetailBuyer,
  OrderDetailDiscount,
  OrderDetailItem,
  OrderDetailTotals,
  PaymentPill,
  PlaceName,
  ShippingPriceSource,
} from '@cod/shared';
import { z } from 'zod';
import type { EditItem, StoredEditItem } from '../edit/cart';
import type { EditBuyer } from '../edit/buyer';
import { engineDiscountsOf } from '../edit/manual-adjustment';
import type { ManualDiscountRow, VariantName } from '../ports/order-detail.port';

/** The delivery and payment pills of a state (D4308): data the dashboard translates, never composed in the UI. */
const PILLS: Readonly<Record<CodOrderState, { delivery: DeliveryPill; payment: PaymentPill }>> = {
  Pending: { delivery: 'not_shipped', payment: 'pending' },
  Scheduled: { delivery: 'not_shipped', payment: 'pending' },
  Confirmed: { delivery: 'not_shipped', payment: 'pending' },
  PartiallyShipped: { delivery: 'in_transit', payment: 'pending' },
  Shipped: { delivery: 'in_transit', payment: 'pending' },
  PartiallyDelivered: { delivery: 'partially_delivered', payment: 'partially_collected' },
  Delivered: { delivery: 'delivered', payment: 'collected' },
  Returned: { delivery: 'returned', payment: 'not_due' },
  Cancelled: { delivery: 'canceled', payment: 'not_due' },
};

const ACCEPTANCE_PILLS: Readonly<Record<OrderDetailAcceptance['kind'], Partial<OrderDetail['pills']>>> = {
  'partly-accepted': { delivery: 'partially_delivered', payment: 'collected' },
  'kept-everything': {},
  'paid-on-return': { payment: 'collected' },
  'back-unpaid': {},
};

/**
 * The pills of an order; what staff recorded of its buyer wins. With a live parcel the delivery badge says what the parcel's tracking status says, so it never
 * contradicts the shipment card (issue 625).
 */
export function pillsOf(
  status: CodOrderState,
  trackingStatus: string | null = null,
  acceptance: OrderDetailAcceptance | null = null,
): OrderDetail['pills'] {
  const parcel = z.enum(TRACKING_STATUSES).safeParse(trackingStatus);
  return {
    ...PILLS[status],
    ...(parcel.success ? { delivery: parcel.data } : {}),
    ...(acceptance === null ? {} : ACCEPTANCE_PILLS[acceptance.kind]),
  };
}

/** What the totals need of an order. */
interface PricedOrder {
  readonly total: number;
  readonly discountTotal: number;
  readonly shippingPriceSource: ShippingPriceSource;
  readonly items: readonly Pick<EditItem, 'totalPrice' | 'quantity'>[];
}

/**
 * The money of an order. The shipping price is never stored: it is `total + discountTotal − Σ line totals`, which
 * holds for every row (the identity `total = subtotal − discountTotal + shipping`). `collected` is the cash an ended
 * parcel brought in, told where it is not the total.
 */
export function totalsOf(order: PricedOrder, collected: number | null = null): OrderDetailTotals {
  const subtotal = order.items.reduce((sum, { totalPrice }) => sum + totalPrice, 0);
  return {
    subtotal,
    shipping: order.total + order.discountTotal - subtotal,
    shippingPriceSource: order.shippingPriceSource,
    discountTotal: order.discountTotal,
    total: order.total,
    itemCount: order.items.reduce((sum, { quantity }) => sum + quantity, 0),
    ...(collected === null || collected === order.total ? {} : { collected }),
  };
}

export const namedVariantIdsOf = (items: readonly StoredEditItem[]): string[] => [
  ...new Set(items.flatMap(({ variantId, packed }) => [variantId, ...packed.map((units) => units.variantId)])),
];

export const productIdsWithoutContentsOf = (items: readonly StoredEditItem[]): string[] => [
  ...new Set(items.flatMap(({ productId, contents }) => (contents === null && productId !== null ? [productId] : []))),
];

export interface CatalogueFacts {
  readonly names: ReadonlyMap<string, VariantName>;
  readonly packProductIds: ReadonlySet<string>;
}

/** The lines of an order and what is packed in them, each under the name it was ordered with. */
export function itemViewsOf(
  items: readonly StoredEditItem[],
  { names, packProductIds }: CatalogueFacts,
): OrderDetailItem[] {
  const nameOf = ({ variantId, variantName }: Pick<StoredEditItem, 'variantId' | 'variantName'>) => ({
    name: variantName ?? names.get(variantId)?.name ?? null,
    sku: names.get(variantId)?.sku ?? null,
  });
  return items.map((item) => ({
    variantId: item.variantId,
    productId: item.productId,
    ...nameOf(item),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.totalPrice,
    ...(item.refusedQuantity === undefined ? {} : { refusedQuantity: item.refusedQuantity }),
    originalUnitPrice: item.originalUnitPrice,
    kind: item.kind ?? 'cart',
    contents: item.contents === null ? null : [...item.contents],
    components: item.packed.map(({ variantName, ...packed }) => ({
      ...packed,
      ...nameOf({ variantId: packed.variantId, variantName }),
    })),
    isPack: item.contents !== null || (item.productId !== null && packProductIds.has(item.productId)),
  }));
}

/** The buyer for the page: a masked order (quota, P9.S1) carries no phone anywhere in the view. */
export function buyerViewOf(buyer: EditBuyer, isMasked: boolean, communeName: PlaceName | null): OrderDetailBuyer {
  return {
    name: buyer.customerName,
    phone: isMasked ? null : buyer.phoneE164,
    wilayaCode: buyer.wilayaCode,
    communeOns: buyer.communeOns,
    communeName,
    address: buyer.address,
    deliveryType: buyer.deliveryType,
    note: buyer.buyerNote,
  };
}

const engineDiscountSchema = z.array(
  z.object({ amount: z.number().int(), offerId: z.string(), code: z.string().optional() }),
);

/**
 * The order's discount lines: the engine's, read from the stored `quoteDiscounts` (its manual sum item left out),
 * then the manual rows an agent added (D4303).
 *
 * @throws {z.ZodError} when the stored JSON is not the engine's list.
 */
export function discountLinesOf(
  quoteDiscounts: string | null,
  manual: readonly ManualDiscountRow[],
): OrderDetailDiscount[] {
  const engine = engineDiscountSchema.parse(JSON.parse(engineDiscountsOf(quoteDiscounts)));
  return [
    ...engine.map(({ offerId, code, amount }) => ({ kind: 'offer' as const, offerId, code: code ?? null, amount })),
    ...manual.map(({ id, amount, note, actorId, createdAt }) => ({
      kind: 'manual' as const,
      id,
      amount,
      note,
      actorId: String(actorId),
      createdAt,
    })),
  ];
}
