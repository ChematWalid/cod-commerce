import { inOrderLockOrder, type OrderEditInput, type OrderEditPreview, type TenantScope } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import {
  type EditCart,
  editedCartOf,
  linesWithContents,
  packsOf,
  quantitiesOf,
  quoteRequestOf,
  storedCartOf,
  targetLinesOf,
} from '../../domain/edit/cart';
import { buildEditDiff, buyerOf, changedFieldsOf, type EditSnapshot } from '../../domain/edit/edit-diff';
import { assertEditable, editReachOf, needsPricing, touchesContact } from '../../domain/edit/edit-rules';
import { EditVariantUnavailableError, OrderEditRefusedError, OrderTotalChangedError } from '../../domain/edit/errors';
import {
  adjustedTotalsOf,
  assertDiscountWithinGoods,
  engineStoredTotalOf,
  type ManualAdjustment,
  quoteDiscountsWith,
} from '../../domain/edit/manual-adjustment';
import { OrderNotFoundError, packRefusalOf } from '../../domain/errors';
import type { ActingAdministratorPort } from '../../domain/ports/order-comment-store.port';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import type { ActionOrderReader } from '../../domain/ports/order-actions.port';
import type { OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { editKindsOf, isUpsellSwitch } from '../../domain/signals/classify';
import { ORDER_OPS_SPANS } from '../../domain/signals/constants';
import { type ActionCaller, callerOrderOf } from '../action-caller';
import { type EditSeen, newEditSeen } from '../signals/observe';
import { codesOf, type EditDraft, engineOf, fieldsOf, itemsOfDraft, previewOf, unpricedDraft } from './edit-draft';
import type {
  EditableOrder,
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
  readonly signals: OrderFlowSignals;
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

/** The order an edit reads once: the read model, the Vendure order under the lock and its manual discounts. */
interface LoadedOrder {
  readonly order: EditableOrder;
  readonly locked: LockedOrder;
  readonly discount: number;
}

/** Previews an edit of an order already read; each call is one engine call and no read of the order. */
export type PreviewOf = (input: OrderEditInput) => Promise<OrderEditPreview>;

function assertRecordable(...carts: readonly EditCart[]): void {
  const unrecorded = new Set(carts.flatMap(linesWithContents).map(({ variantId }) => variantId));
  if (unrecorded.size === 0) return;
  throw packRefusalOf([...unrecorded].map((variantId) => ({ variantId, reason: 'pack-changed' })));
}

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
   * Reads the order once (reach, lock-free load, manual discounts) and hands `use` that order and a previewer of edits
   * of it: the upsell prices every option this way, each total exactly what `edit` would apply. Writes nothing.
   *
   * @throws {OrderNotFoundError} for an order outside the caller's reach.
   */
  async withPreviews<T>(
    caller: OrderEditCaller,
    id: string,
    use: (order: EditableOrder, locked: LockedOrder, preview: PreviewOf) => Promise<T>,
  ): Promise<T> {
    const loaded = await this.loadOf(caller, id, false);
    return use(loaded.order, loaded.locked, async (input) => {
      const draft = await this.draftFrom(caller, loaded, input);
      assertEditable(draft.reach, draft.requested);
      return draft.preview;
    });
  }

  /**
   * Applies the edit and answers what it did; `seen` learns what it does, for the signal the API records once the
   * transaction has committed (or failed).
   *
   * @throws {OrderEditRefusedError} nothing to edit, not editable, payment settled, discounts above the goods, stock.
   * @throws {OrderTotalChangedError} when the re-price differs from `input.expectedTotal`; nothing is written.
   */
  async edit(
    caller: OrderEditCaller,
    id: string,
    request: EditRequest,
    seen: EditSeen = newEditSeen(),
  ): Promise<OrderEditPreview> {
    const draft = await this.draftOf(caller, id, request, true);
    seen.kinds = editKindsOf(draft.requested);
    seen.drift = draft.priced === null ? null : Math.abs(draft.preview.drift);
    seen.upsellSwitch = draft.priced !== null && isUpsellSwitch(seen.kinds, draft.before.quantities);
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
    const loaded = await this.loadOf(caller, id, forUpdate);
    return this.draftFrom(caller, loaded, typeof request === 'function' ? request(loaded.order) : request);
  }

  private async loadOf(caller: OrderEditCaller, id: string, forUpdate: boolean): Promise<LoadedOrder> {
    const reached = await callerOrderOf(this.ports.orders, caller, id);
    const locked = await this.ports.editor.lock(caller.scope, reached.storeId, reached.orderId, forUpdate);
    const order = await this.ports.projection.find(caller.scope, reached.id);
    if (order === null) throw new OrderNotFoundError();
    return { order, locked, discount: await this.ports.discounts.totalOf(caller.scope, order) };
  }

  private async draftFrom(caller: OrderEditCaller, loaded: LoadedOrder, input: OrderEditInput): Promise<EditDraft> {
    const { order, locked } = loaded;
    const adjustments = this.adjustmentsOf(caller, loaded, input);
    const stored = storedCartOf(order.items);
    const edited = editedCartOf(stored, input);
    const before: EditSnapshot = {
      total: order.total,
      shipping: locked.quotedShipping,
      shippingSource: order.shippingPriceSource,
      quantities: quantitiesOf(stored),
      packs: packsOf(stored),
      buyer: order.buyer,
    };
    const override = adjustments.next.shippingOverride;
    const wanted: EditSnapshot = {
      ...before,
      shipping: override ?? before.shipping,
      shippingSource: override === null ? 'quote' : 'manual',
      quantities: quantitiesOf(edited),
      packs: packsOf(edited),
      buyer: input.client === undefined ? order.buyer : buyerOf(input.client),
    };
    const requested = changedFieldsOf(before, wanted);
    const base = { order, input, locked, before, requested, adjustment: adjustments.next };
    const reach = editReachOf(order, locked.hasLiveFulfilment);
    if (reach !== 'all' || !needsPricing(requested)) return unpricedDraft({ ...base, reach, after: wanted });
    return this.pricedDraft(caller.scope, { ...base, reach, wanted, stored: adjustments.stored });
  }

  /** The stored and the next manual adjustment; a shipping source change needs `orders.discount` on the store. */
  private adjustmentsOf(
    caller: OrderEditCaller,
    { order, locked, discount }: LoadedOrder,
    input: OrderEditInput,
  ): Adjustments {
    const storedManual = order.shippingPriceSource === 'manual';
    const nextManual = (input.shippingPriceSource ?? order.shippingPriceSource) === 'manual';
    const touchesShipping = input.shippingPriceSource !== undefined && (nextManual || storedManual);
    if (touchesShipping && !caller.discountStoreIds.includes(order.storeId)) {
      throw new OrderEditRefusedError(C.DISCOUNT_PERMISSION_REQUIRED);
    }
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
    const edited = editedCartOf(cart, input);
    const repriced = await this.ports.signals.traced(ORDER_OPS_SPANS.editReprice, () =>
      this.ports.repricer.reprice(scope, order.storeId, {
        current: quoteRequestOf(cart, order.buyer, order.channel, codesOf(order)),
        next: quoteRequestOf(edited, wanted.buyer, order.channel, codesOf(order)),
        storedTotal: engineStoredTotalOf(order.total, stored),
        appliedOffers: order.appliedOffers,
        buyerOrdersBefore: order.buyerOrdersBefore,
      }),
    );
    if (!repriced.available) {
      const { unavailableVariantIds, packProblems } = repriced;
      throw unavailableVariantIds.length > 0
        ? new EditVariantUnavailableError(unavailableVariantIds)
        : packRefusalOf(packProblems);
    }
    assertRecordable(cart, edited);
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
    // The shared lock order (D4967): the order row was locked on load, then the counters, then the stock rows.
    await inOrderLockOrder({
      counters: () => this.ports.repricer.moveUses(scope, order.storeId, order.appliedOffers, priced.appliedOffers),
      stock: () =>
        this.ports.editor.apply(scope, order.storeId, order.orderId, {
          lines: targetLinesOf(priced.after.lines),
          quotedShipping: preview.after.shipping,
          quoteDiscounts: quoteDiscountsWith(priced.quoteDiscounts, adjustment),
          expectedTotal: preview.after.total,
        }),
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
