import { inOrderLockOrder, type OrderEditInput, type OrderEditPreview, type TenantScope } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { itemsOf, type NewEditItem, quantitiesOf, quoteRequestOf } from '../../domain/edit/cart';
import { buildEditDiff, changedFieldsOf, type EditSnapshot } from '../../domain/edit/edit-diff';
import { assertEditable, needsPricing, touchesContact } from '../../domain/edit/edit-rules';
import { EditVariantUnavailableError, OrderEditRefusedError, OrderTotalChangedError } from '../../domain/edit/errors';
import {
  adjustedTotalsOf,
  assertDiscountWithinGoods,
  engineStoredTotalOf,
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
import {
  assertPermitted,
  type EditPricingCaller,
  type LoadedOrder,
  type OrderEditCaller,
  type RequestedEdit,
  requestedEditOf,
} from './edit-request';
import { codesOf, type EditDraft, engineOf, fieldsOf, type PricedDraft, previewOf, unpricedDraft } from './edit-draft';
import type {
  AcceptedPack,
  EditableOrder,
  EditItemIds,
  LockedOrder,
  ManualDiscountTotals,
  OrderEditedPublisher,
  OrderEditor,
  OrderEditProjection,
  OrderRepricer,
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
  readonly ids: EditItemIds;
}

/** An edit as the agent sent it, or built from the order read under the edit's lock (a contact edit, D4305). */
export type EditRequest = OrderEditInput | ((order: EditableOrder) => OrderEditInput);

/** Previews an edit of an order already read; each call is one engine call and no read of the order. */
export type PreviewOf = (input: OrderEditInput) => Promise<OrderEditPreview>;

/** What only trusted code adds to an edit: where its signal learns from, and contents another order already had. */
export interface EditOptions {
  readonly seen?: EditSeen;
  readonly acceptedContents?: readonly AcceptedPack[];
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
  async preview(
    caller: OrderEditCaller,
    id: string,
    request: EditRequest,
    { acceptedContents }: Pick<EditOptions, 'acceptedContents'> = {},
  ): Promise<OrderEditPreview> {
    const loaded = await this.loadOf(caller, id, false);
    const draft = await this.draftOf(caller, loaded, request, acceptedContents);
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
    caller: EditPricingCaller,
    id: string,
    use: (order: EditableOrder, locked: LockedOrder, preview: PreviewOf) => Promise<T>,
  ): Promise<T> {
    const loaded = await this.loadOf(caller, id, false);
    return use(loaded.order, loaded.locked, async (input) => {
      const draft = await this.draftFrom(caller.scope, requestedEditOf(caller, loaded, input));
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
    { seen = newEditSeen(), acceptedContents }: EditOptions = {},
  ): Promise<OrderEditPreview> {
    const loaded = await this.loadOf(caller, id, true);
    const draft = await this.draftOf(caller, loaded, request, acceptedContents);
    seen.kinds = editKindsOf(draft.requested);
    seen.drift = draft.priced === null ? null : Math.abs(draft.preview.drift);
    seen.upsellSwitch = draft.priced !== null && isUpsellSwitch(seen.kinds, draft.before.quantities);
    assertEditable(draft.reach, draft.requested);
    if (draft.priced !== null) {
      if (!draft.locked.paymentEditable) throw new OrderEditRefusedError(C.EDIT_PAYMENT_LOCKED);
      assertDiscountWithinGoods(engineOf(draft.priced.after), draft.adjustment);
    }
    if (draft.preview.after.total !== draft.input.expectedTotal) throw new OrderTotalChangedError(draft.preview);
    const items = draft.priced === null ? null : await this.applyPriced(caller.scope, draft, draft.priced);
    await this.ports.projection.save(caller.scope, draft.order.id, fieldsOf(draft), items);
    await this.record(caller.scope, draft);
    return draft.preview;
  }

  private async draftOf(
    caller: OrderEditCaller,
    loaded: LoadedOrder,
    request: EditRequest,
    acceptedContents?: readonly AcceptedPack[],
  ): Promise<EditDraft> {
    const input = typeof request === 'function' ? request(loaded.order) : request;
    const edit = requestedEditOf(caller, loaded, input);
    assertPermitted(caller, edit);
    return this.draftFrom(caller.scope, edit, acceptedContents);
  }

  private async loadOf(caller: ActionCaller, id: string, forUpdate: boolean): Promise<LoadedOrder> {
    const reached = await callerOrderOf(this.ports.orders, caller, id);
    const locked = await this.ports.editor.lock(caller.scope, reached.storeId, reached.orderId, forUpdate);
    const order = await this.ports.projection.find(caller.scope, reached.id);
    if (order === null) throw new OrderNotFoundError();
    return { order, locked, discount: await this.ports.discounts.totalOf(caller.scope, order) };
  }

  private draftFrom(
    scope: TenantScope,
    edit: RequestedEdit,
    acceptedContents: readonly AcceptedPack[] = [],
  ): Promise<EditDraft> | EditDraft {
    const { draft, wanted } = edit;
    if (draft.reach !== 'all' || !needsPricing(draft.requested)) return unpricedDraft({ ...draft, after: wanted });
    return this.pricedDraft(scope, edit, acceptedContents);
  }

  private async pricedDraft(
    scope: TenantScope,
    edit: RequestedEdit,
    acceptedContents: readonly AcceptedPack[],
  ): Promise<EditDraft> {
    const { draft, wanted, cart, edited, storedAdjustment } = edit;
    const { order, adjustment } = draft;
    const repriced = await this.ports.signals.traced(ORDER_OPS_SPANS.editReprice, () =>
      this.ports.repricer.reprice(scope, order.storeId, {
        current: quoteRequestOf(cart, order.buyer, order.channel, codesOf(order)),
        next: quoteRequestOf(edited, wanted.buyer, order.channel, codesOf(order)),
        storedTotal: engineStoredTotalOf(order.total, storedAdjustment),
        appliedOffers: order.appliedOffers,
        buyerOrdersBefore: order.buyerOrdersBefore,
        acceptedContents: [...order.recordedContents, ...acceptedContents],
      }),
    );
    if (!repriced.available) {
      const { unavailableVariantIds, packProblems } = repriced;
      throw unavailableVariantIds.length > 0
        ? new EditVariantUnavailableError(unavailableVariantIds)
        : packRefusalOf(packProblems);
    }
    const beforeTotals = adjustedTotalsOf(engineOf(repriced.before), storedAdjustment);
    const afterTotals = adjustedTotalsOf(engineOf(repriced.after), adjustment);
    const after: EditSnapshot = {
      ...wanted,
      total: afterTotals.total,
      shipping: afterTotals.shipping,
      quantities: quantitiesOf({ lines: repriced.after.lines, addons: [] }),
    };
    const items = itemsOf(repriced.after.lines, edited.lines);
    const preview = previewOf(order, [beforeTotals, afterTotals], items, changedFieldsOf(draft.before, after));
    return { ...draft, after, preview, priced: { ...repriced, items } };
  }

  /**
   * The offer uses the edited cart holds, then Vendure (it refuses short stock before its own writes); answers the
   * lines under the ids their rows take.
   */
  private async applyPriced(
    scope: TenantScope,
    draft: EditDraft,
    priced: PricedDraft,
  ): Promise<readonly NewEditItem[]> {
    const { order, preview, adjustment } = draft;
    const items = priced.items.map((item) => ({ ...item, id: this.ports.ids.next() }));
    await inOrderLockOrder({
      counters: () => this.ports.repricer.moveUses(scope, order.storeId, order.appliedOffers, priced.appliedOffers),
      stock: () =>
        this.ports.editor.apply(scope, order.storeId, order.orderId, {
          lines: items,
          packs: { lines: items, recorded: order.recordedContents },
          quotedShipping: preview.after.shipping,
          quoteDiscounts: quoteDiscountsWith(priced.quoteDiscounts, adjustment),
          expectedTotal: preview.after.total,
        }),
    });
    return items;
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
