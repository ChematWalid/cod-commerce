import type { OrderEditInput, OrderEditPreview, OrderTotals, Quote, TenantScope } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import {
  editedCartOf,
  itemsOf,
  quantitiesOf,
  quoteRequestOf,
  storedCartOf,
  targetLinesOf,
} from '../../domain/edit/cart';
import { buildEditDiff, buyerOf, changedFieldsOf, type EditSnapshot } from '../../domain/edit/edit-diff';
import {
  assertEditable,
  editReachOf,
  type EditReach,
  needsPricing,
  touchesContact,
} from '../../domain/edit/edit-rules';
import { EditVariantUnavailableError, OrderEditRefusedError, OrderTotalChangedError } from '../../domain/edit/errors';
import {
  adjustedTotalsOf,
  assertDiscountWithinGoods,
  type EngineTotals,
  engineStoredTotalOf,
  type ManualAdjustment,
  quoteDiscountsWith,
} from '../../domain/edit/manual-adjustment';
import { OrderNotFoundError } from '../../domain/errors';
import type { ActingAdministratorPort } from '../../domain/ports/order-comment-store.port';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import type { ActionOrderReader } from '../../domain/ports/order-actions.port';
import { type ActionCaller, callerOrderOf } from '../action-caller';
import type {
  EditableOrder,
  EditedOrderFields,
  LockedOrder,
  ManualDiscountTotals,
  OrderEditedPublisher,
  OrderEditor,
  OrderEditProjection,
  OrderRepricer,
  PricedEdit,
} from './ports';

/** What the edit reads and writes through. */
export interface OrderEditPorts {
  readonly orders: ActionOrderReader;
  readonly projection: OrderEditProjection;
  readonly editor: OrderEditor;
  readonly repricer: OrderRepricer;
  readonly discounts: ManualDiscountTotals;
  readonly timeline: OrderTimelineWriter;
  readonly publisher: OrderEditedPublisher;
  readonly administrator: ActingAdministratorPort;
}

/** The editing caller: the reach of `orders.edit`, and the stores where it also holds `orders.discount` (D4303). */
export interface OrderEditCaller extends ActionCaller {
  readonly discountStoreIds: readonly string[];
}

/** The order's manual adjustment as stored, and as the edit leaves it. */
interface Adjustments {
  readonly stored: ManualAdjustment;
  readonly next: ManualAdjustment;
}

/** An edit as the agent sent it, or built from the order read under the edit's lock (a contact edit, D4305). */
export type EditRequest = OrderEditInput | ((order: EditableOrder) => OrderEditInput);

/** An edit read and priced, nothing written yet. `priced` is null when nothing needed the engine (a note or name). */
interface EditDraft {
  readonly order: EditableOrder;
  readonly input: OrderEditInput;
  readonly locked: LockedOrder;
  readonly reach: EditReach;
  readonly requested: readonly string[];
  readonly adjustment: ManualAdjustment;
  readonly before: EditSnapshot;
  readonly after: EditSnapshot;
  readonly preview: OrderEditPreview;
  readonly priced: PricedEdit | null;
}

const engineOf = (quote: Quote): EngineTotals => ({
  subtotal: quote.subtotal,
  discountTotal: quote.discountTotal,
  shipping: quote.delivery.price,
  total: quote.total,
});

const codesOf = (order: EditableOrder): string[] =>
  order.appliedOffers.flatMap((offer) => (offer.code === undefined ? [] : [offer.code]));

/** The order's totals as stored, for an edit the engine never priced. */
const storedTotalsOf = (order: EditableOrder, shipping: number): OrderTotals => ({
  goods: order.items.reduce((sum, item) => sum + item.totalPrice, 0),
  shipping,
  discounts: order.discountTotal,
  total: order.total,
});

/**
 * Edits a placed order (P4.S3, D4301–D4303, D4309, D4310): items, buyer, delivery, shipping and note, at the engine's
 * price. Each call reads the order within the caller's reach (another's is not found), takes the order-row lock every
 * order-ops move takes first, re-prices the stored and the edited cart, and either answers the preview or, when the
 * agent's `expectedTotal` still holds, writes Vendure, the offer uses, the read model, the timeline row and the
 * `order.edited` event in the caller's transaction. An edit is not a move: no status, count or stock compensation moves.
 */
export class OrderEditService {
  constructor(private readonly ports: OrderEditPorts) {}

  /**
   * What the edit would do now; writes nothing and takes no lock.
   *
   * @throws {OrderEditRefusedError} nothing to edit, or more than the order's state allows.
   */
  async preview(caller: OrderEditCaller, id: string, request: EditRequest): Promise<OrderEditPreview> {
    const draft = await this.draftOf(caller, id, request, false);
    assertEditable(draft.reach, draft.requested);
    return draft.preview;
  }

  /**
   * Applies the edit and answers what it did.
   *
   * @throws {OrderEditRefusedError} nothing to edit, not editable, payment settled, discounts above the goods, stock.
   * @throws {OrderTotalChangedError} when the re-price differs from `input.expectedTotal`; nothing is written.
   */
  async edit(caller: OrderEditCaller, id: string, request: EditRequest): Promise<OrderEditPreview> {
    const draft = await this.draftOf(caller, id, request, true);
    assertEditable(draft.reach, draft.requested);
    if (draft.priced !== null) {
      if (!draft.locked.paymentEditable) throw new OrderEditRefusedError(C.EDIT_PAYMENT_LOCKED);
      assertDiscountWithinGoods(engineOf(draft.priced.after), draft.adjustment);
    }
    if (draft.preview.after.total !== draft.input.expectedTotal) throw new OrderTotalChangedError(draft.preview);
    if (draft.priced !== null) await this.applyPriced(caller.scope, draft, draft.priced);
    await this.ports.projection.save(caller.scope, draft.order.id, fieldsOf(draft), itemsOfDraft(draft));
    await this.record(caller.scope, draft);
    return draft.preview;
  }

  private async draftOf(
    caller: OrderEditCaller,
    id: string,
    request: EditRequest,
    forUpdate: boolean,
  ): Promise<EditDraft> {
    const reached = await callerOrderOf(this.ports.orders, caller, id);
    const locked = await this.ports.editor.lock(caller.scope, reached.storeId, reached.orderId, forUpdate);
    const order = await this.ports.projection.find(caller.scope, reached.id);
    if (order === null) throw new OrderNotFoundError();
    const input = typeof request === 'function' ? request(order) : request;
    const adjustments = await this.adjustmentsOf(caller, order, locked, input);
    const before: EditSnapshot = {
      total: order.total,
      shipping: locked.quotedShipping,
      shippingSource: order.shippingPriceSource,
      quantities: quantitiesOf(storedCartOf(order.items)),
      buyer: order.buyer,
    };
    const override = adjustments.next.shippingOverride;
    const wanted: EditSnapshot = {
      ...before,
      shipping: override ?? before.shipping,
      shippingSource: override === null ? 'quote' : 'manual',
      quantities: quantitiesOf(editedCartOf(storedCartOf(order.items), input)),
      buyer: buyerOf(input.client),
    };
    const requested = changedFieldsOf(before, wanted);
    const base = { order, input, locked, before, requested, adjustment: adjustments.next };
    const reach = editReachOf(order.status, locked.hasLiveFulfilment);
    if (reach !== 'all' || !needsPricing(requested)) return unpricedDraft({ ...base, reach, after: wanted });
    return this.pricedDraft(caller.scope, { ...base, reach, wanted, stored: adjustments.stored });
  }

  /** The stored and the next manual adjustment; a shipping source change needs `orders.discount` on the store. */
  private async adjustmentsOf(
    caller: OrderEditCaller,
    order: EditableOrder,
    locked: LockedOrder,
    input: OrderEditInput,
  ): Promise<Adjustments> {
    const storedManual = order.shippingPriceSource === 'manual';
    const nextManual = (input.shippingPriceSource ?? order.shippingPriceSource) === 'manual';
    const touchesShipping = input.shippingPriceSource !== undefined && (nextManual || storedManual);
    if (touchesShipping && !caller.discountStoreIds.includes(order.storeId)) {
      throw new OrderEditRefusedError(C.DISCOUNT_PERMISSION_REQUIRED);
    }
    const discount = await this.ports.discounts.totalOf(caller.scope, order.id);
    return {
      stored: { discount, shippingOverride: storedManual ? locked.quotedShipping : null },
      next: { discount, shippingOverride: nextManual ? (input.shippingPrice ?? locked.quotedShipping) : null },
    };
  }

  private async pricedDraft(
    scope: TenantScope,
    draft: Omit<EditDraft, 'after' | 'preview' | 'priced'> & {
      readonly wanted: EditSnapshot;
      readonly stored: ManualAdjustment;
    },
  ): Promise<EditDraft> {
    const { order, wanted, input, stored, adjustment } = draft;
    const cart = storedCartOf(order.items);
    const repriced = await this.ports.repricer.reprice(scope, order.storeId, {
      current: quoteRequestOf(cart, order.buyer, order.channel, codesOf(order)),
      next: quoteRequestOf(editedCartOf(cart, input), wanted.buyer, order.channel, codesOf(order)),
      storedTotal: engineStoredTotalOf(order.total, stored),
      appliedOffers: order.appliedOffers,
      buyerOrdersBefore: order.buyerOrdersBefore,
    });
    if (!repriced.available) throw new EditVariantUnavailableError(repriced.unavailableVariantIds);
    const beforeTotals = adjustedTotalsOf(engineOf(repriced.before), stored);
    const afterTotals = adjustedTotalsOf(engineOf(repriced.after), adjustment);
    const after: EditSnapshot = {
      ...wanted,
      total: afterTotals.total,
      shipping: afterTotals.shipping,
      quantities: quantitiesOf({ lines: repriced.after.lines, addons: [] }),
    };
    const preview = previewOf(order, [beforeTotals, afterTotals], repriced.after, changedFieldsOf(draft.before, after));
    return { ...draft, after, preview, priced: repriced };
  }

  /** The offer uses the edited cart holds, then Vendure (it refuses short stock before its own writes). */
  private async applyPriced(scope: TenantScope, draft: EditDraft, priced: PricedEdit): Promise<void> {
    const { order, preview, adjustment } = draft;
    // Lock order: offer-use counters before stock rows, as intake takes them, so an edit and a placement cannot deadlock.
    await this.ports.repricer.moveUses(scope, order.storeId, order.appliedOffers, priced.appliedOffers);
    await this.ports.editor.apply(scope, order.storeId, order.orderId, {
      lines: targetLinesOf(priced.after.lines),
      quotedShipping: preview.after.shipping,
      quoteDiscounts: quoteDiscountsWith(priced.quoteDiscounts, adjustment),
      expectedTotal: preview.after.total,
    });
  }

  /** A new phone's guest, the timeline row (no values), `order.edited`, and `order.contact_edited` for a contact. */
  private async record(scope: TenantScope, draft: EditDraft): Promise<void> {
    const { order, before, after, adjustment } = draft;
    if (after.buyer.phoneE164 !== before.buyer.phoneE164) {
      await this.ports.projection.relinkGuest(scope, order.storeId, order.id, after.buyer.phoneE164);
    }
    const { changedFields, payload } = buildEditDiff(before, after, adjustment.discount);
    const actorId = await this.ports.administrator.idOf(scope);
    const entry = { codOrderId: order.id, storeId: order.storeId, kind: 'edit', actorKind: 'staff', actorId } as const;
    await this.ports.timeline.append(scope, { ...entry, payload });
    const ids = { orderId: order.orderId, codOrderId: order.id, storeId: order.storeId };
    await this.ports.publisher.publish(scope, { ...ids, totalBefore: before.total, totalAfter: after.total });
    if (touchesContact(changedFields)) await this.ports.publisher.contactEdited(scope, ids);
  }
}

/** A priced edit's preview: both totals, measured from the stored total (D4303), and the engine's lines. */
function previewOf(
  order: EditableOrder,
  [before, after]: readonly [OrderTotals, OrderTotals],
  quote: Quote,
  fields: readonly string[],
): OrderEditPreview {
  return {
    before,
    after,
    delta: after.total - order.total,
    drift: before.total - order.total,
    lines: quote.lines.map(({ variantId, quantity, unitPrice, totalPrice }) => ({
      variantId,
      quantity,
      unitPrice,
      lineTotal: totalPrice,
    })),
    fields: [...fields],
  };
}

/** A note or name edit, or any edit of an order the engine no longer prices (dispatched, closed, under a fulfilment). */
function unpricedDraft(draft: Omit<EditDraft, 'preview' | 'priced'>): EditDraft {
  const totals = storedTotalsOf(draft.order, draft.before.shipping);
  const preview = { before: totals, after: totals, delta: 0, drift: 0, lines: [], fields: [...draft.requested] };
  return { ...draft, preview, priced: null };
}

/** The read-model columns of a draft: the engine's offers when it priced, the stored ones otherwise. */
function fieldsOf({ order, after, preview, priced, adjustment }: EditDraft): EditedOrderFields {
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

const itemsOfDraft = ({ order, priced }: EditDraft) => (priced === null ? order.items : itemsOf(priced.after.lines));
