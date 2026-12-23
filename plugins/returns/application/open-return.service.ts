import {
  exchangeOutcomeOf,
  type OpenReturnBody,
  RETURN_ERROR_CODES as C,
  type ReturnableOrderView,
  type TenantScope,
} from '@cod/shared';
import { ReturnRefusalError } from '../domain/errors';
import { askedOf, type AskedReturn, newReturnOf, skipReasonOf, statusOf, takenOf } from '../domain/opening';
import type {
  OpenReturnSignals,
  ReturnCaller,
  ReturnedOrder,
  ReturnedOrders,
  ReturnJournal,
} from '../domain/ports/returned-orders.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { goodsPlaceOf, lastFailedExchangeOf, PLANNED_BECOMES } from '../domain/return-state';
import { allLeftOf, type ChosenUnits, unitsLeftOf } from '../domain/units';

/** What opening returns works with. */
export interface OpenReturnPorts<C> {
  readonly orders: ReturnedOrders<C>;
  readonly returns: ReturnsStore;
  readonly journal: ReturnJournal;
  readonly signals: OpenReturnSignals;
  readonly now: () => Date;
}

/** An order whose parcel reached its end, as an event told it. `parcelId` is null for an order moved by hand. */
export interface EndedParcel {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly parcelId: string | null;
  readonly at: Date;
}

/** The goods of an exchange that is being placed. */
export interface PlannedExchange {
  readonly exchangeOrderId: string;
  readonly items: readonly ChosenUnits[];
}

/**
 * Opens, plans and cancels returns (D5300, D5301). Every write locks the order's row first, then reads its returns, so
 * no unit is held by two of them. An exchange's original is locked before the exchange itself.
 */
export class OpenReturnService<Ctx> {
  constructor(private readonly ports: OpenReturnPorts<Ctx>) {}

  /**
   * What can still come back of the order, line by line; writes nothing.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND` for an order out of the caller's reach.
   */
  returnable(ctx: Ctx, orderId: string): Promise<ReturnableOrderView> {
    return this.ports.orders.run(ctx, async (caller) => {
      const order = await this.reached(caller, orderId, false);
      const { returns } = await this.standingOf(caller.scope, order);
      const left = unitsLeftOf(order.items, returns);
      const suggested = await this.suggestedOf(caller.scope, order, returns);
      return {
        status: statusOf(order, returns, left),
        items: order.items.map(({ id, productId, variantId, label, quantity }) => ({
          itemId: id,
          productId,
          variantId,
          label,
          ordered: quantity,
          left: left.get(id) ?? 0,
          suggested: Math.min(left.get(id) ?? 0, suggested.get(id) ?? 0),
        })),
      };
    });
  }

  /**
   * Opens a return of the `chosen` units of a delivered order (D5323). An order that came back and has no return for it
   * gets that one instead, with every unit left, whatever was chosen.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND`, `NOT_DELIVERED`, `IN_PROGRESS` or `UNITS_EXCEEDED`; nothing is opened.
   */
  async open(ctx: Ctx, orderId: string, chosen: OpenReturnBody['items']): Promise<{ id: string }> {
    // A refusal is thrown after the commit: what a lost event left planned has settled on the way, and must stay so.
    const opened = await this.ports.orders.run(ctx, async (caller) => {
      const order = await this.reached(caller, orderId, true);
      const returns = await this.settlePlanned(caller.scope, order);
      try {
        return await this.openAsStaff(caller.scope, order, askedOf(order, returns, chosen));
      } catch (error: unknown) {
        if (error instanceof ReturnRefusalError) return error;
        throw error;
      }
    });
    if (opened instanceof ReturnRefusalError) throw opened;
    return opened;
  }

  /**
   * Cancels a return that staff opened by mistake; its units can come back again.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND`, or `NOT_CANCELLABLE` for any other kind or state.
   */
  cancel(ctx: Ctx, returnId: string): Promise<{ id: string }> {
    return this.ports.orders.run(ctx, async (caller) => {
      const { scope } = caller;
      const found = await this.ports.returns.find(scope, returnId);
      if (found === null) throw new ReturnRefusalError(C.NOT_FOUND);
      await this.reached(caller, found.codOrderId, true);
      const cancelled = { ...found, state: 'void' } as const;
      const isCancelled =
        found.kind === 'after-delivery' &&
        (await this.ports.returns.change(scope, returnId, 'open', { state: 'void' }));
      if (!isCancelled) throw new ReturnRefusalError(C.NOT_CANCELLABLE);
      await this.journalStaff(scope, cancelled, await this.ports.orders.actorOf(scope));
      return { id: returnId };
    });
  }

  /** Opens the return of an order whose goods came back undelivered: every unit left, once per order (D5311). */
  async openUndelivered(scope: TenantScope, { codOrderId, storeId, parcelId, at }: EndedParcel): Promise<void> {
    const order = await this.ports.orders.find(scope, [storeId], codOrderId, { lock: true });
    const returns = order === null ? [] : await this.settlePlanned(scope, order);
    const own = returns.find(({ kind }) => kind === 'undelivered');
    if (own !== undefined) await this.nameParcel(scope, own, parcelId);
    const items = order === null ? [] : allLeftOf(order.items, unitsLeftOf(order.items, returns));
    const reason = skipReasonOf(order, returns, items);
    if (order === null || reason !== undefined) {
      this.ports.signals.skipped(scope, codOrderId, reason ?? 'not-found');
      return;
    }
    const draft = { ...newReturnOf(order, items), kind: 'undelivered', parcelId, openedAt: at } as const;
    await this.ports.journal.moved(scope, await this.ports.returns.insert(scope, draft));
  }

  /**
   * Settles the return planned for the exchange `codOrderId` once its parcel ended: open when it was delivered, void
   * when it came back. Does nothing for an order that is no exchange.
   */
  async openExchange(scope: TenantScope, { codOrderId, storeId, parcelId }: EndedParcel): Promise<void> {
    const { orders } = this.ports;
    const exchange = await orders.find(scope, [storeId], codOrderId);
    if (exchange === null || exchange.exchangeOfOrderId === null) return;
    const original = await orders.find(scope, [storeId], exchange.exchangeOfOrderId, { lock: true });
    if (original === null) throw new Error(`Exchange ${codOrderId} has no original in its store`);
    const returns = await this.settlePlanned(scope, original);
    const planned = returns.find(({ exchangeOrderId }) => exchangeOrderId === codOrderId);
    if (planned !== undefined) await this.nameParcel(scope, planned, parcelId);
  }

  /**
   * Holds the goods an exchange will bring back, in the transaction that places it. `order` is locked by the caller.
   *
   * @throws {ReturnRefusalError} `NOT_DELIVERED`, `IN_PROGRESS` or `UNITS_EXCEEDED`; the caller must roll back.
   */
  async plan(scope: TenantScope, order: ReturnedOrder, { exchangeOrderId, items }: PlannedExchange): Promise<void> {
    const returns = await this.settlePlanned(scope, order);
    if (goodsPlaceOf(order) !== 'delivered') throw new ReturnRefusalError(C.NOT_DELIVERED);
    const expected = takenOf(order, returns, items);
    const planned = { kind: 'exchange', state: 'planned', openedAt: null, exchangeOrderId } as const;
    await this.ports.returns.insert(scope, { ...newReturnOf(order, expected), ...planned });
  }

  /**
   * Turns the order's planned return into what its exchange's outcome makes of it, and answers the order's returns as
   * they then are. `order` is locked by the caller. It runs in every flow that writes, so neither a lost event nor a
   * move by hand leaves an order blocked.
   */
  async settlePlanned(scope: TenantScope, order: ReturnedOrder): Promise<readonly ReturnRecord[]> {
    const { returns, settled } = await this.standingOf(scope, order);
    if (settled === undefined) return returns;
    const { id, state, openedAt } = settled;
    if (!(await this.ports.returns.change(scope, id, 'planned', { state, openedAt }))) {
      throw new Error(`Return ${id} left "planned" without the lock of its order`);
    }
    await this.ports.journal.moved(scope, settled);
    return returns;
  }

  /** The order's returns with the planned one as its exchange's outcome makes it, and that one when it changes. */
  private async standingOf(
    scope: TenantScope,
    order: ReturnedOrder,
  ): Promise<{ returns: readonly ReturnRecord[]; settled?: ReturnRecord }> {
    const returns = await this.ports.returns.ofOrder(scope, order.id);
    const planned = returns.find(({ state }) => state === 'planned');
    const exchange = await this.exchangeOf(scope, planned);
    if (planned === undefined || exchange === null) return { returns };
    const state = PLANNED_BECOMES[exchangeOutcomeOf(exchange)];
    if (state === 'planned') return { returns };
    const openedAt = state === 'open' ? (exchange.deliveredAt ?? this.ports.now()) : null;
    const settled = { ...planned, state, openedAt };
    return { returns: returns.map((record) => (record === planned ? settled : record)), settled };
  }

  private exchangeOf(scope: TenantScope, record: ReturnRecord | undefined): Promise<ReturnedOrder | null> {
    if (record === undefined || record.exchangeOrderId === null) return Promise.resolve(null);
    return this.ports.orders.find(scope, [record.storeId], record.exchangeOrderId);
  }

  /** The units of a refused exchange, whose goods may have come back anyway; a cancelled one never left. */
  private async suggestedOf(
    scope: TenantScope,
    order: ReturnedOrder,
    returns: readonly ReturnRecord[],
  ): Promise<ReadonlyMap<string, number>> {
    const failed = lastFailedExchangeOf(returns);
    const exchange = await this.exchangeOf(scope, failed);
    const wasRefused = exchange !== null && goodsPlaceOf(exchange) === 'back';
    return new Map(wasRefused ? failed?.items.map(({ itemId, quantity }) => [itemId, quantity]) : []);
  }

  private async openAsStaff(scope: TenantScope, order: ReturnedOrder, asked: AskedReturn): Promise<{ id: string }> {
    const openedById = await this.ports.orders.actorOf(scope);
    const draft = { ...newReturnOf(order, asked.items), kind: asked.kind, openedAt: this.ports.now(), openedById };
    const opened = await this.ports.returns.insert(scope, draft);
    await this.journalStaff(scope, opened, openedById);
    return { id: opened.id };
  }

  private async journalStaff(scope: TenantScope, record: ReturnRecord, actorId: number | null): Promise<void> {
    await this.ports.journal.moved(scope, record, { actorId });
    await this.ports.journal.asked(scope, record);
  }

  /** `order.returned` may be heard before the parcel's own event, which is the one that names the parcel. */
  private async nameParcel(scope: TenantScope, record: ReturnRecord, parcelId: string | null): Promise<void> {
    if (parcelId === null || record.parcelId !== null) return;
    await this.ports.returns.change(scope, record.id, 'open', { parcelId });
  }

  private async reached({ scope, storeIds, assigned }: ReturnCaller, id: string, lock: boolean) {
    const order = await this.ports.orders.find(scope, storeIds, id, { lock });
    const isOthers =
      order !== null &&
      assigned?.storeIds.includes(order.storeId) === true &&
      order.assigneeId !== assigned.administratorId;
    if (order === null || isOthers) throw new ReturnRefusalError(C.NOT_FOUND);
    return order;
  }
}
