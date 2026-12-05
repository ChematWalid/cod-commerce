import type { ManualDiscount, ManualDiscountInput, OrderEditPreview, OrderTotals, TenantScope } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { quantitiesOf, storedCartOf } from '../../domain/edit/cart';
import { buildEditDiff, EDIT_FIELDS, type EditSnapshot } from '../../domain/edit/edit-diff';
import { editReachOf } from '../../domain/edit/edit-rules';
import { ManualDiscountNotFoundError, OrderEditRefusedError, OrderTotalChangedError } from '../../domain/edit/errors';
import {
  adjustedTotalsOf,
  assertDiscountWithinGoods,
  engineDiscountsOf,
  type ManualAdjustment,
  quoteDiscountsWith,
  storedEngineTotalsOf,
} from '../../domain/edit/manual-adjustment';
import { OrderNotFoundError } from '../../domain/errors';
import type { ActingAdministratorPort } from '../../domain/ports/order-comment-store.port';
import type { ActionOrderReader } from '../../domain/ports/order-actions.port';
import type { OrderFlowSignals } from '../../domain/ports/order-signals.port';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import { type ActionCaller, callerOrderOf } from '../action-caller';
import { storedTotalsOf } from '../edit/edit-draft';
import { observeCall } from '../signals/observe';
import type {
  EditableOrder,
  LockedOrder,
  ManualDiscountTotals,
  OrderEditedPublisher,
  OrderEditor,
  OrderEditProjection,
} from '../edit/ports';

/** A manual discount row to add (D4303). */
export interface NewManualDiscount {
  readonly storeId: string;
  readonly codOrderId: string;
  readonly amount: number;
  readonly note: string;
  readonly actorId: number;
}

/** The business's `order_manual_discount` rows. */
export interface ManualDiscountRows extends ManualDiscountTotals {
  add(scope: TenantScope, discount: NewManualDiscount): Promise<ManualDiscount>;
  /** Deletes discount `id` of order `codOrderId` and answers its amount; null when that order has no such row. */
  remove(scope: TenantScope, codOrderId: string, id: string): Promise<number | null>;
}

/** What a discount change reads and writes through: the edit's own ports, so Vendure is written one way only. */
export interface ManualDiscountPorts {
  readonly orders: ActionOrderReader;
  readonly projection: OrderEditProjection;
  readonly editor: OrderEditor;
  readonly rows: ManualDiscountRows;
  readonly timeline: OrderTimelineWriter;
  readonly publisher: OrderEditedPublisher;
  readonly administrator: ActingAdministratorPort;
  readonly signals: OrderFlowSignals;
}

/** A discount added and the order's totals after it. */
export interface ManualDiscountAdded {
  readonly discount: ManualDiscount;
  readonly totals: OrderTotals;
}

/** A row written, and how much it moves the order's manual sum. */
interface RowChange<T> {
  readonly moved: number;
  readonly result: T;
}

/** The order's money as stored, for the refusal of a discount asked on a stale total: re-send with its `after.total`. */
const storedPreviewOf = (order: EditableOrder, locked: LockedOrder): OrderEditPreview => {
  const totals = storedTotalsOf(order, locked.quotedShipping);
  return { before: totals, after: totals, delta: 0, drift: 0, lines: [], fields: [] };
};

/** The order under its row lock, its stored manual sum and who acts. */
interface Held {
  readonly order: EditableOrder;
  readonly locked: LockedOrder;
  readonly manual: number;
  readonly actorId: number;
}

/**
 * Adds and removes an order's manual discounts (D4303) on the order edit's path: the order within the caller's reach,
 * the shared order-row lock first, editable only before dispatch, the same cart re-applied in Vendure with the new
 * manual sum in `quoteDiscounts` and the exact total checked, then the read model, a timeline `edit` row of numbers
 * only (D4309) and `order.edited` (D4310), all in the caller's transaction. The cart is not re-priced: the total
 * moves by exactly the discount, whatever today's prices are.
 */
export class ManualDiscountService {
  constructor(private readonly ports: ManualDiscountPorts) {}

  /**
   * Takes `input.amount` off the order.
   *
   * @throws {OrderEditRefusedError} not editable, payment settled, or the discounts would pass the goods.
   * @throws {OrderTotalChangedError} the order's total is no longer `input.expectedTotal`; nothing is written.
   */
  async add(caller: ActionCaller, id: string, input: ManualDiscountInput): Promise<ManualDiscountAdded> {
    const { amount, note, expectedTotal } = input;
    const { result, totals } = await this.observed('add', () =>
      this.change(caller, id, expectedTotal, async ({ order, actorId }) => {
        const row = { storeId: order.storeId, codOrderId: order.id, actorId, amount, note };
        return { moved: amount, result: await this.ports.rows.add(caller.scope, row) };
      }),
    );
    return { discount: result, totals };
  }

  /**
   * Gives the discount `discountId` of the order back.
   *
   * @throws {ManualDiscountNotFoundError} when the order holds no such discount.
   * @throws {OrderEditRefusedError} not editable or payment settled.
   * @throws {OrderTotalChangedError} the order's total is no longer `expectedTotal`; nothing is written.
   */
  async remove(caller: ActionCaller, id: string, discountId: string, expectedTotal: number): Promise<OrderTotals> {
    const { totals } = await this.observed('remove', () =>
      this.change(caller, id, expectedTotal, async ({ order }) => {
        const amount = await this.ports.rows.remove(caller.scope, order.id, discountId);
        if (amount === null) throw new ManualDiscountNotFoundError();
        return { moved: -amount, result: amount };
      }),
    );
    return totals;
  }

  private observed<T>(op: 'add' | 'remove', work: () => Promise<T>): Promise<T> {
    return observeCall(work, (ended) => {
      this.ports.signals.discountEnded(op, ended);
    });
  }

  /** Runs `write` (the row change and how much it moves the manual sum) on the held order, then applies it. */
  private async change<T>(
    caller: ActionCaller,
    id: string,
    expectedTotal: number,
    write: (held: Held) => Promise<RowChange<T>>,
  ) {
    const held = await this.hold(caller, id);
    const { order, locked, manual } = held;
    if (order.total !== expectedTotal) throw new OrderTotalChangedError(storedPreviewOf(order, locked));
    const { moved, result } = await write(held);
    const goods = order.items.reduce((sum, item) => sum + item.totalPrice, 0);
    const engine = storedEngineTotalsOf({ ...order, goods }, locked.quotedShipping, manual);
    // A typed shipping price stays typed: the discount moves the total, never the shipping (D4303).
    const shippingOverride = order.shippingPriceSource === 'manual' ? locked.quotedShipping : null;
    const adjustment: ManualAdjustment = { discount: manual + moved, shippingOverride };
    assertDiscountWithinGoods(engine, adjustment);
    const after = adjustedTotalsOf(engine, adjustment);
    await this.ports.editor.apply(caller.scope, order.storeId, order.orderId, {
      lines: order.items,
      quotedShipping: locked.quotedShipping,
      quoteDiscounts: quoteDiscountsWith(engineDiscountsOf(locked.quoteDiscounts), adjustment),
      expectedTotal: after.total,
    });
    await this.save(caller.scope, order, after, adjustment.discount);
    await this.record(caller.scope, held, after.total, adjustment.discount);
    return { result, totals: after };
  }

  /** The order within reach, locked as every edit locks it, if it may still change. */
  private async hold(caller: ActionCaller, id: string): Promise<Held> {
    const reached = await callerOrderOf(this.ports.orders, caller, id);
    const locked = await this.ports.editor.lock(caller.scope, reached.storeId, reached.orderId, true);
    const order = await this.ports.projection.find(caller.scope, reached.id);
    if (order === null) throw new OrderNotFoundError();
    if (editReachOf(order.status, locked.hasLiveFulfilment) !== 'all') {
      throw new OrderEditRefusedError(C.ORDER_NOT_EDITABLE);
    }
    if (!locked.paymentEditable) throw new OrderEditRefusedError(C.EDIT_PAYMENT_LOCKED);
    const manual = await this.ports.rows.totalOf(caller.scope, order.id);
    return { order, locked, manual, actorId: await this.ports.administrator.idOf(caller.scope) };
  }

  /** The read model's totals; the cart, offers and buyer stay as stored. */
  private save(scope: TenantScope, order: EditableOrder, after: OrderTotals, manual: number): Promise<void> {
    return this.ports.projection.save(
      scope,
      order.id,
      {
        total: after.total,
        discountTotal: after.discounts,
        hasDiscount: order.appliedOffers.length > 0 || manual > 0,
        offerIds: [...new Set(order.appliedOffers.map((offer) => offer.offerId))],
        appliedOffers: order.appliedOffers,
        buyerOrdersBefore: order.buyerOrdersBefore,
        buyer: order.buyer,
        shippingPriceSource: order.shippingPriceSource,
      },
      order.items,
    );
  }

  /** The timeline `edit` row (the manual sum and both totals, no buyer value) and `order.edited`. */
  private async record(scope: TenantScope, held: Held, total: number, manual: number): Promise<void> {
    const { order, locked, actorId } = held;
    const before: EditSnapshot = {
      total: order.total,
      shipping: locked.quotedShipping,
      shippingSource: order.shippingPriceSource,
      quantities: quantitiesOf(storedCartOf(order.items)),
      buyer: order.buyer,
    };
    const { changedFields, payload } = buildEditDiff(before, { ...before, total }, manual);
    const fields = [EDIT_FIELDS.manualDiscount, ...changedFields];
    const entry = { codOrderId: order.id, storeId: order.storeId, kind: 'edit', actorKind: 'staff', actorId } as const;
    await this.ports.timeline.append(scope, { ...entry, payload: { ...payload, changedFields: fields } });
    await this.ports.publisher.publish(scope, {
      orderId: order.orderId,
      codOrderId: order.id,
      storeId: order.storeId,
      totalBefore: order.total,
      totalAfter: total,
    });
  }
}
