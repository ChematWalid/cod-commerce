import type { OrderEditInput, OrderEditPreview, OrderTotals, Quote } from '@cod/shared';
import type { EditItem } from '../../domain/edit/cart';
import type { EditSnapshot } from '../../domain/edit/edit-diff';
import type { EditReach } from '../../domain/edit/edit-rules';
import type { EngineTotals, ManualAdjustment } from '../../domain/edit/manual-adjustment';
import type { RepriceDrift } from '../../domain/ports/order-signals.port';
import { NO_PRICE_TODAY } from '../../domain/signals/constants';
import type { EditableOrder, EditedOrderFields, LockedOrder, PricedEdit } from './ports';

export interface PricedDraft extends PricedEdit {
  readonly items: readonly EditItem[];
}

/** An edit read and priced, nothing written yet. `priced` is null when nothing needed the engine (a note or name). */
export interface EditDraft {
  readonly order: EditableOrder;
  readonly input: OrderEditInput;
  readonly locked: LockedOrder;
  readonly reach: EditReach;
  readonly requested: readonly string[];
  readonly adjustment: ManualAdjustment;
  readonly before: EditSnapshot;
  readonly after: EditSnapshot;
  readonly preview: OrderEditPreview;
  readonly priced: PricedDraft | null;
}

export const engineOf = (quote: Quote): EngineTotals => ({
  subtotal: quote.subtotal,
  discountTotal: quote.discountTotal,
  shipping: quote.delivery.price,
  total: quote.total,
});

export const codesOf = (order: EditableOrder): string[] =>
  order.appliedOffers.flatMap((offer) => (offer.code === undefined ? [] : [offer.code]));

/** The order's totals as stored, for an edit the engine never priced. */
export const storedTotalsOf = (order: EditableOrder, shipping: number): OrderTotals => ({
  goods: order.items.reduce((sum, item) => sum + item.totalPrice, 0),
  shipping,
  discounts: order.discountTotal,
  total: order.total,
});

export function previewOf(
  order: EditableOrder,
  [before, after]: readonly [OrderTotals | null, OrderTotals],
  items: readonly EditItem[],
  fields: readonly string[],
): OrderEditPreview {
  return {
    before,
    after,
    delta: after.total - order.total,
    drift: before === null ? null : before.total - order.total,
    lines: items.map(({ variantId, quantity, unitPrice, totalPrice, contents }) => ({
      variantId,
      quantity,
      unitPrice,
      lineTotal: totalPrice,
      contents: contents === null ? null : [...contents],
    })),
    fields: [...fields],
  };
}

/** A note or name edit, or any edit of an order the engine no longer prices (dispatched, closed, under a fulfilment). */
export function unpricedDraft(draft: Omit<EditDraft, 'preview' | 'priced'>): EditDraft {
  const totals = storedTotalsOf(draft.order, draft.before.shipping);
  const preview = { before: totals, after: totals, delta: 0, drift: 0, lines: [], fields: [...draft.requested] };
  return { ...draft, preview, priced: null };
}

export function repriceDriftOf({ priced, preview: { drift } }: EditDraft): RepriceDrift | null {
  if (priced === null) return null;
  return drift === null ? NO_PRICE_TODAY : Math.abs(drift);
}

/** The read-model columns of a draft: the engine's offers when it priced, the stored ones otherwise. */
export function fieldsOf({ order, after, preview, priced, adjustment }: EditDraft): EditedOrderFields {
  const appliedOffers = priced?.appliedOffers ?? order.appliedOffers;
  return {
    total: preview.after.total,
    discountTotal: preview.after.discounts,
    hasDiscount: appliedOffers.length > 0 || adjustment.discount > 0,
    offerIds: [...new Set(appliedOffers.map((offer) => offer.offerId))],
    appliedOffers,
    buyerOrdersBefore: priced?.buyerOrdersBefore ?? order.buyerOrdersBefore,
    buyer: after.buyer,
    shippingPriceSource: after.shippingSource,
  };
}
