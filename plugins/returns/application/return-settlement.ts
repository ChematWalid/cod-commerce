import { exchangeOutcomeOf, goodsPlaceOf, type TenantScope } from '@cod/shared';
import { canTakeAgain, newReturnOf, skipReasonOf } from '../domain/opening';
import type { ExchangeLinks } from '../domain/ports/exchanges.port';
import type { ReturnEvents } from '../domain/ports/return-processing.port';
import type {
  OpenReturnSignals,
  ReturnedOrder,
  ReturnedOrders,
  ReturnJournal,
  StaffMove,
} from '../domain/ports/returned-orders.port';
import type { NewReturn, ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { holdsUnits, isInProgress, PLANNED_BECOMES } from '../domain/return-state';
import { allLeftOf, unitsLeftOf } from '../domain/units';

/** What opening returns works with. */
export interface OpenReturnPorts<C> {
  readonly orders: ReturnedOrders<C>;
  readonly returns: ReturnsStore;
  readonly journal: ReturnJournal;
  readonly events: Pick<ReturnEvents, 'standingChanged'>;
  readonly signals: OpenReturnSignals;
  readonly now: () => Date;
}

export type ReturnPatch = Parameters<ReturnsStore['change']>[3];
type ReturnMove = ReturnPatch & Pick<ReturnRecord, 'state'>;

/**
 * Brings an order's returns in line with what became of its parcel and its exchanges. `order` is always locked by the
 * caller, except for {@link standingOf}, which only reads.
 */
export class ReturnSettlement {
  constructor(
    private readonly ports: Omit<OpenReturnPorts<never>, 'orders'> & {
      readonly orders: Pick<ReturnedOrders<never>, 'find'>;
      readonly links: Pick<ExchangeLinks, 'makeCurrent'>;
    },
  ) {}

  /**
   * Turns the order's planned return into what its exchange's outcome makes of it, and answers the order's returns as
   * they then are. `order` is locked by the caller. It runs in every flow that writes, so neither a lost event nor a
   * move by hand leaves an order blocked; one that ends void frees its units for what waited for them.
   */
  async settlePlanned(scope: TenantScope, order: ReturnedOrder): Promise<readonly ReturnRecord[]> {
    const { returns, settled } = await this.standingOf(scope, order);
    if (settled === undefined) return returns;
    const { state, openedAt } = settled;
    await this.changed(scope, { ...settled, state: 'planned' }, { state, openedAt });
    await this.ports.journal.moved(scope, settled);
    return state === 'void' ? this.openWaiting(scope, order) : returns;
  }

  /** The order's returns with the planned one as its exchange's outcome makes it, and that one when it changes. */
  async standingOf(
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

  /** The exchange the return was planned for, as it is now. */
  exchangeOf(scope: TenantScope, record: ReturnRecord | undefined): Promise<ReturnedOrder | null> {
    if (record === undefined || record.exchangeOrderId === null) return Promise.resolve(null);
    return this.ports.orders.find(scope, [record.storeId], record.exchangeOrderId);
  }

  /**
   * Opens what waited for a return that just ended, if anything did (R18, R19); answers the order's returns. A delivered
   * exchange's return goes before the order's undelivered one: that one takes every unit left, so it would leave the
   * exchange's none, while after the exchange's it still gets the rest.
   */
  async openWaiting(scope: TenantScope, order: ReturnedOrder): Promise<readonly ReturnRecord[]> {
    const returns = await this.ports.returns.ofOrder(scope, order.id);
    const waiting = returns.find(
      (record) => record.state === 'void' && record.conflictAt !== null && canTakeAgain(order, returns, record),
    );
    if (waiting !== undefined) {
      if (!(await this.reopen(scope, waiting))) return this.openWaiting(scope, order);
    } else if (skipReasonOf(order, returns) === undefined) {
      await this.insertUndelivered(scope, order, returns, { parcelId: null, openedAt: this.ports.now() });
    } else return returns;
    return this.ports.returns.ofOrder(scope, order.id);
  }

  async forgetConflicts(scope: TenantScope, order: ReturnedOrder): Promise<void> {
    if (goodsPlaceOf(order) !== 'delivered') return;
    for (const record of await this.conflictedInProgress(scope, order.id)) {
      await this.changed(scope, record, { conflictAt: null });
    }
  }

  async conflictedInProgress(scope: TenantScope, codOrderId: string): Promise<readonly ReturnRecord[]> {
    const returns = await this.ports.returns.ofOrder(scope, codOrderId);
    return returns.filter((record) => record.conflictAt !== null && isInProgress(record));
  }

  /** Reopens the void `record` of an exchange that was delivered after all, or tells staff once that it cannot (R19). */
  async reopenOrFlag(
    scope: TenantScope,
    order: ReturnedOrder,
    returns: readonly ReturnRecord[],
    record: ReturnRecord,
  ): Promise<void> {
    if (record.conflictAt !== null) return;
    if (canTakeAgain(order, returns, record)) {
      await this.reopen(scope, record);
      return;
    }
    const { parcelId } = record;
    await this.changed(scope, record, { parcelId, conflictAt: this.ports.now() });
    await this.ports.journal.conflicted(scope, record);
    await this.ports.signals.conflicted(scope, record);
  }

  async leaveOpen(
    scope: TenantScope,
    original: ReturnedOrder,
    record: ReturnRecord,
    staff: StaffMove | null = null,
  ): Promise<boolean> {
    const exchange = await this.exchangeOf(scope, record);
    if (record.state !== 'open' || exchange === null) return false;
    const state = PLANNED_BECOMES[exchangeOutcomeOf(exchange)];
    if (state === 'open') return false;
    await this.move(scope, record, { state, openedAt: null, conflictAt: null }, staff);
    if (state === 'void') await this.openWaiting(scope, original);
    return true;
  }

  async move(
    scope: TenantScope,
    record: ReturnRecord,
    patch: ReturnMove,
    staff: StaffMove | null,
  ): Promise<ReturnRecord> {
    await this.changed(scope, record, patch);
    const moved = { ...record, ...patch };
    await this.ports.journal.moved(scope, moved, staff ?? undefined);
    if (staff !== null && moved.state !== 'planned') await this.ports.journal.asked(scope, moved);
    return moved;
  }

  /** Opens the return of an order that came back undelivered, with every unit left. */
  async insertUndelivered(
    scope: TenantScope,
    order: ReturnedOrder,
    returns: readonly ReturnRecord[],
    opening: Pick<ReturnRecord, 'parcelId' | 'openedAt'>,
  ): Promise<void> {
    const items = allLeftOf(order.items, unitsLeftOf(order.items, returns));
    const draft = { ...newReturnOf(order, items), kind: 'undelivered', ...opening } as const;
    await this.ports.journal.moved(scope, await this.insert(scope, draft));
  }

  /** `order.returned` may be heard before the parcel's own event, which is the one that names the parcel. */
  async nameParcel(scope: TenantScope, record: ReturnRecord, parcelId: string | null): Promise<void> {
    if (parcelId === null || record.parcelId !== null) return;
    await this.ports.returns.change(scope, record.id, 'open', { parcelId });
  }

  /** Brings the void `record` back as its exchange now stands, and names that exchange on the original again. */
  async reopen(scope: TenantScope, record: ReturnRecord): Promise<boolean> {
    const exchange = await this.exchangeOf(scope, record);
    const state = exchange === null ? 'open' : PLANNED_BECOMES[exchangeOutcomeOf(exchange)];
    const openedAt = state === 'open' ? (exchange?.deliveredAt ?? this.ports.now()) : null;
    const reopened = { state, openedAt, parcelId: record.parcelId, conflictAt: null } as const;
    await this.changed(scope, record, state === 'void' ? { conflictAt: null } : reopened);
    if (state === 'void') return false;
    await this.nameExchangeOf(scope, record);
    await this.ports.journal.moved(scope, { ...record, ...reopened });
    return true;
  }

  async nameExchangeOf(
    scope: TenantScope,
    { codOrderId: originalId, exchangeOrderId: exchangeId }: Pick<ReturnRecord, 'codOrderId' | 'exchangeOrderId'>,
  ): Promise<void> {
    if (exchangeId !== null) await this.ports.links.makeCurrent(scope, { originalId, exchangeId });
  }

  async changed(scope: TenantScope, record: ReturnRecord, patch: ReturnPatch): Promise<void> {
    const { id, state } = record;
    if (!(await this.ports.returns.change(scope, id, state, patch))) {
      throw new Error(`Return ${id} left "${state}" without the lock of its order`);
    }
    const after = { ...record, ...patch };
    const isFlagMoved = (record.conflictAt === null) !== (after.conflictAt === null);
    if (isFlagMoved || holdsUnits(record) !== holdsUnits(after)) await this.ports.events.standingChanged(scope, after);
  }

  async insert(scope: TenantScope, draft: NewReturn): Promise<ReturnRecord> {
    const placed = await this.ports.returns.insert(scope, draft);
    if (holdsUnits(placed)) await this.ports.events.standingChanged(scope, placed);
    return placed;
  }
}
