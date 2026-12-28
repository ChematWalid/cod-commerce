import {
  exchangeOutcomeOf,
  type OpenReturnBody,
  type PermissionKey,
  RETURN_ERROR_CODES as C,
  type ReturnableOrderView,
  type TenantScope,
  goodsPlaceOf,
} from '@cod/shared';
import { failureOf, ReturnRefusalError } from '../domain/errors';
import {
  askedOf,
  type AskedReturn,
  newReturnOf,
  skipReasonOf,
  statusOf,
  takesEveryUnit,
  takenOf,
  undeliveredOf,
} from '../domain/opening';
import type { ReturnedOrder } from '../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';
import { isCancellable, lastFailedExchangeOf, returnOfExchange } from '../domain/return-state';
import { type ChosenUnits, unitsLeftOf } from '../domain/units';
import { reachedOrder } from './reached-order';
import type { OpenReturnPorts, ReturnSettlement } from './return-settlement';

/** What a member needs on the order's store, beside `orders.view` (D5323). */
const OPEN_RETURNS: PermissionKey = 'orders.returns.create';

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
  constructor(
    private readonly ports: OpenReturnPorts<Ctx>,
    private readonly settlement: ReturnSettlement,
  ) {}

  /**
   * What can still come back of the order, line by line; writes nothing.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND` for an order out of the caller's reach.
   */
  returnable(ctx: Ctx, orderId: string): Promise<ReturnableOrderView> {
    return this.ports.orders.run(ctx, OPEN_RETURNS, async (caller) => {
      const order = await reachedOrder(this.ports.orders, caller, orderId, { lock: false, names: true });
      const { returns } = await this.settlement.standingOf(caller.scope, order);
      const left = unitsLeftOf(order.items, returns);
      const suggested = await this.suggestedOf(caller.scope, order, returns);
      const takesAll = takesEveryUnit(order, returns);
      return {
        status: statusOf(order, returns, left),
        takesAll,
        items: order.items.map(({ id, productId, variantId, label, quantity }) => ({
          itemId: id,
          productId,
          variantId,
          label,
          ordered: quantity,
          left: left.get(id) ?? 0,
          suggested: Math.min(left.get(id) ?? 0, takesAll ? quantity : (suggested.get(id) ?? 0)),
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
    let businessId: string | undefined;
    const failed = (error: unknown): void => {
      const about = { businessId, codOrderId: orderId, kind: 'after-delivery' } as const;
      this.ports.signals.openFailed({ ...about, ...failureOf(error) });
    };
    // A refusal is thrown after the commit: what a lost event left planned has settled on the way, and must stay so.
    const opened = this.ports.orders.run(ctx, OPEN_RETURNS, async (caller) => {
      businessId = caller.scope.businessId;
      const order = await reachedOrder(this.ports.orders, caller, orderId, { lock: true });
      const returns = await this.settlement.settlePlanned(caller.scope, order);
      try {
        return await this.openAsStaff(caller.scope, order, askedOf(order, returns, chosen));
      } catch (error: unknown) {
        if (error instanceof ReturnRefusalError) return error;
        throw error;
      }
    });
    const answer = await opened.catch((error: unknown) => {
      failed(error);
      throw error;
    });
    if (!(answer instanceof ReturnRefusalError)) return answer;
    failed(answer);
    throw answer;
  }

  /**
   * Cancels a return that staff opened by mistake, or one of an undelivered parcel whose goods the buyer has (R18); its
   * units can come back again, and a return that waited for them opens.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND`, or `NOT_CANCELLABLE` for any other kind or state.
   */
  cancel(ctx: Ctx, returnId: string): Promise<{ id: string }> {
    return this.ports.orders.run(ctx, OPEN_RETURNS, async (caller) => {
      const { scope } = caller;
      const found = await this.ports.returns.find(scope, returnId);
      if (found === null) throw new ReturnRefusalError(C.NOT_FOUND);
      const order = await reachedOrder(this.ports.orders, caller, found.codOrderId, { lock: true });
      const isMistake = isCancellable(found, goodsPlaceOf(order));
      if (!isMistake || !(await this.ports.returns.change(scope, returnId, 'open', { state: 'void' }))) {
        throw new ReturnRefusalError(C.NOT_CANCELLABLE);
      }
      await this.journalStaff(scope, { ...found, state: 'void' }, await this.ports.orders.actorOf(scope));
      await this.settlement.openWaiting(scope, order);
      return { id: returnId };
    });
  }

  /** Opens the return of an order whose goods came back undelivered: every unit left, once per order (D5311). */
  async openUndelivered(scope: TenantScope, { codOrderId, storeId, parcelId, at }: EndedParcel): Promise<void> {
    const order = await this.ports.orders.find(scope, [storeId], codOrderId, { lock: true });
    const returns = order === null ? [] : await this.settlement.settlePlanned(scope, order);
    const own = undeliveredOf(returns);
    if (own !== undefined) await this.settlement.nameParcel(scope, own, parcelId);
    const reason = skipReasonOf(order, returns);
    if (order === null || reason !== undefined) {
      this.ports.signals.skipped(scope, codOrderId, reason ?? 'not-found');
      return;
    }
    await this.settlement.insertUndelivered(scope, order, returns, { parcelId, openedAt: at });
  }

  /**
   * Settles the return planned for the exchange `codOrderId` once its parcel ended: open when it was delivered, void
   * when it came back. One that was void already reopens when the exchange was delivered after all (R18). Does nothing
   * for an order that is no exchange. `onExchange` is called as soon as the order is known to be one.
   */
  async openExchange(
    scope: TenantScope,
    { codOrderId, storeId, parcelId }: EndedParcel,
    onExchange?: () => void,
  ): Promise<void> {
    const { orders } = this.ports;
    // Every delivery comes through here: an ordinary one stops after one small row.
    if (!(await orders.isExchange(scope, storeId, codOrderId))) return;
    onExchange?.();
    const exchange = await orders.find(scope, [storeId], codOrderId);
    if (exchange === null || exchange.exchangeOfOrderId === null) return;
    const original = await orders.find(scope, [storeId], exchange.exchangeOfOrderId, { lock: true });
    if (original === null) throw new Error(`Exchange ${codOrderId} has no original in its store`);
    const returns = await this.settlement.settlePlanned(scope, original);
    const own = returnOfExchange(returns, codOrderId);
    if (own === undefined) return;
    if (own.state === 'void' && exchangeOutcomeOf(exchange) === 'delivered') {
      await this.settlement.reopenOrFlag(scope, original, returns, { ...own, parcelId: own.parcelId ?? parcelId });
    } else await this.settlement.nameParcel(scope, own, parcelId);
  }

  /** Its parcel was delivered: a warning on an exchange of it, given while it was not, is over. */
  async deliveredAgain(scope: TenantScope, { codOrderId, storeId }: Omit<EndedParcel, 'parcelId' | 'at'>) {
    if ((await this.settlement.conflictedInProgress(scope, codOrderId)).length === 0) return;
    const order = await this.ports.orders.find(scope, [storeId], codOrderId, { lock: true });
    if (order !== null) await this.settlement.forgetConflicts(scope, order);
  }

  /**
   * Holds the goods an exchange will bring back, in the transaction that places it. `order` is locked by the caller.
   *
   * @throws {ReturnRefusalError} `NOT_DELIVERED`, `IN_PROGRESS` or `UNITS_EXCEEDED`; the caller must roll back.
   */
  async plan(scope: TenantScope, order: ReturnedOrder, { exchangeOrderId, items }: PlannedExchange): Promise<void> {
    const returns = await this.settlement.settlePlanned(scope, order);
    if (goodsPlaceOf(order) !== 'delivered') throw new ReturnRefusalError(C.NOT_DELIVERED);
    const expected = takenOf(order, returns, items);
    const planned = { kind: 'exchange', state: 'planned', openedAt: null, exchangeOrderId } as const;
    await this.ports.returns.insert(scope, { ...newReturnOf(order, expected), ...planned });
  }

  /** The units of a refused exchange, whose goods may have come back anyway; a cancelled one never left. */
  private async suggestedOf(
    scope: TenantScope,
    order: ReturnedOrder,
    returns: readonly ReturnRecord[],
  ): Promise<ReadonlyMap<string, number>> {
    const failed = lastFailedExchangeOf(returns);
    const exchange = await this.settlement.exchangeOf(scope, failed);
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
}
