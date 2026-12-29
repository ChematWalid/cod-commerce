import { exchangeOutcomeOf, type ReturnState, type TenantScope, type UndoneReturn } from '@cod/shared';
import { isContradicted } from '../domain/contradiction';
import { canTakeAgain } from '../domain/opening';
import type { EndCorrection, SettledCorrection } from '../domain/ports/corrected-ends.port';
import type { ReturnEvents } from '../domain/ports/return-processing.port';
import type {
  OpenReturnSignals,
  ReturnedOrder,
  ReturnedOrders,
  ReturnJournal,
} from '../domain/ports/returned-orders.port';
import type { ReturnedStock } from '../domain/ports/returned-stock.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { isInProgress, PLANNED_BECOMES, returnOfExchange } from '../domain/return-state';
import { totalsOf } from '../domain/split';
import { ReturnReversal } from './return-reversal';
import type { ReturnSettlement } from './return-settlement';

export interface CorrectedReturnsPorts {
  readonly orders: Pick<ReturnedOrders<never>, 'find'>;
  readonly returns: ReturnsStore;
  readonly journal: Pick<ReturnJournal, 'moved' | 'conflicted'>;
  readonly events: Pick<ReturnEvents, 'reversed'>;
  readonly stock: Pick<ReturnedStock, 'reversed'>;
  readonly signals: Pick<OpenReturnSignals, 'conflicted' | 'reversed'>;
  readonly now: () => Date;
}

interface CorrectedOrders {
  readonly order: ReturnedOrder;
  readonly original: ReturnedOrder | null;
}

/** Refused goods on their way back are no longer waited for: whatever the new end is, nothing was accepted in part. */
const isUndone = (record: ReturnRecord, correction: SettledCorrection): boolean =>
  isContradicted(record, correction) || (record.kind === 'refused' && record.state === 'open');

type Patch = Parameters<ReturnsStore['change']>[3];

export class CorrectedReturnsService {
  private readonly reversal: ReturnReversal;

  constructor(
    private readonly ports: CorrectedReturnsPorts,
    private readonly settlement: Pick<
      ReturnSettlement,
      'openWaiting' | 'exchangeOf' | 'forgetConflicts' | 'leaveOpen' | 'move' | 'reopenOrFlag'
    >,
  ) {
    this.reversal = new ReturnReversal(ports, settlement);
  }

  async needsPerson(tx: TenantScope, { codOrderId, storeId }: Omit<EndCorrection, 'to'>): Promise<boolean> {
    return ((await this.ports.orders.find(tx, [storeId], codOrderId))?.acceptedTotal ?? null) !== null;
  }

  async contradictedBy(tx: TenantScope, correction: EndCorrection): Promise<readonly UndoneReturn[]> {
    const returns = await this.returnsOf(tx, await this.locked(tx, correction));
    const contradicted: UndoneReturn[] = [];
    for (const record of returns) {
      if (record.state !== 'processed' || !isContradicted(record, correction)) continue;
      const totals = totalsOf(await this.ports.returns.linesOf(tx, record.id));
      contradicted.push({ id: record.id, kind: record.kind, ...totals });
    }
    return contradicted;
  }

  async settle(tx: TenantScope, correction: SettledCorrection): Promise<void> {
    const locked = await this.locked(tx, correction);
    const { order, original } = locked;
    await this.ports.returns.clearRefused(tx, order.id);
    if (original !== null) await this.settleExchange(tx, { order, original }, correction);
    await this.settleOwn(tx, order, correction);
    if (correction.reverseReturnIds.length > 0) await this.takeBackStock(tx, locked, correction);
  }

  private async takeBackStock(
    tx: TenantScope,
    locked: CorrectedOrders,
    { endId, reverseReturnIds }: SettledCorrection,
  ): Promise<void> {
    const reversed = (await this.returnsOf(tx, locked)).filter(
      ({ id, state }) => state === 'reversed' && reverseReturnIds.includes(id),
    );
    await this.reversal.takeBackStock(tx, reversed, endId);
  }

  private async returnsOf(tx: TenantScope, { order, original }: CorrectedOrders): Promise<readonly ReturnRecord[]> {
    const own = await this.ports.returns.ofOrder(tx, order.id);
    return original === null ? own : [...own, ...(await this.ports.returns.ofOrder(tx, original.id))];
  }

  private async locked(tx: TenantScope, { codOrderId, storeId }: EndCorrection): Promise<CorrectedOrders> {
    const { orders } = this.ports;
    const originalId = (await orders.find(tx, [storeId], codOrderId))?.exchangeOfOrderId ?? null;
    const original = originalId === null ? null : await orders.find(tx, [storeId], originalId, { lock: true });
    const order = await orders.find(tx, [storeId], codOrderId, { lock: true });
    if (order === null) throw new Error(`No order ${codOrderId} whose returns follow its corrected end`);
    return { order, original };
  }

  private async settleOwn(tx: TenantScope, order: ReturnedOrder, correction: SettledCorrection): Promise<void> {
    let isFreed = false;
    for (const record of await this.ports.returns.ofOrder(tx, order.id)) {
      if (record.kind === 'exchange' && isInProgress(record)) {
        if (correction.to !== 'delivered') await this.flag(tx, record);
      } else if (isUndone(record, correction) && (await this.undone(tx, record, correction))) {
        isFreed = true;
        const exchange = await this.settlement.exchangeOf(tx, record);
        if (exchange !== null) await this.flag(tx, await this.replace(tx, order, record, exchange));
      }
    }
    await this.settlement.forgetConflicts(tx, order);
    if (isFreed) await this.settlement.openWaiting(tx, order);
  }

  private async settleExchange(
    tx: TenantScope,
    { order: exchange, original }: { readonly order: ReturnedOrder; readonly original: ReturnedOrder },
    correction: SettledCorrection,
  ): Promise<void> {
    const returns = await this.ports.returns.ofOrder(tx, original.id);
    const own = returnOfExchange(returns, exchange.id);
    if (own === undefined) return;
    const state = PLANNED_BECOMES[exchangeOutcomeOf(exchange)];
    if (own.state === 'void') return this.settleVoid(tx, original, { returns, own, state });
    if (state === 'open' || own.state === 'planned') return;
    if (await this.settlement.leaveOpen(tx, original, own, correction.staff)) return;
    if (await this.undone(tx, own, correction)) await this.replace(tx, original, own, exchange);
    if (state === 'void') await this.settlement.openWaiting(tx, original);
  }

  private async settleVoid(
    tx: TenantScope,
    original: ReturnedOrder,
    { returns, own, state }: { returns: readonly ReturnRecord[]; own: ReturnRecord; state: ReturnState },
  ): Promise<void> {
    if (state === 'void' && own.conflictAt !== null) await this.change(tx, own, { conflictAt: null });
    if (state === 'open') return this.settlement.reopenOrFlag(tx, original, returns, own);
    if (state !== 'planned') return;
    if (!canTakeAgain(original, returns, own)) return this.flag(tx, own);
    await this.change(tx, own, { state, conflictAt: null });
    await this.ports.journal.moved(tx, { ...own, state });
  }

  private async undone(tx: TenantScope, record: ReturnRecord, correction: SettledCorrection): Promise<boolean> {
    if (record.state === 'open') {
      await this.settlement.move(tx, record, { state: 'void' }, correction.staff);
      return true;
    }
    if (record.state !== 'processed') return false;
    if (!correction.reverseReturnIds.includes(record.id)) throw new Error(`Nobody agreed to undo return ${record.id}`);
    await this.reversal.reverse(tx, record, correction);
    return true;
  }

  private async replace(
    tx: TenantScope,
    original: ReturnedOrder,
    reversed: ReturnRecord,
    exchange: ReturnedOrder,
  ): Promise<ReturnRecord> {
    const expected = PLANNED_BECOMES[exchangeOutcomeOf(exchange)];
    const { storeId, codOrderId, kind, parcelId, exchangeOrderId, items } = reversed;
    const kept = { storeId, codOrderId, kind, parcelId, exchangeOrderId, items };
    const isFree = canTakeAgain(original, await this.ports.returns.ofOrder(tx, original.id), kept);
    const state = isFree ? expected : 'void';
    const openedAt = state === 'open' ? this.ports.now() : null;
    const placed = await this.ports.returns.insert(tx, { ...kept, state, openedAt, openedById: null });
    if (state !== 'void') await this.ports.journal.moved(tx, placed);
    else if (expected !== 'void') await this.flag(tx, placed);
    return state === expected ? placed : { ...placed, conflictAt: this.ports.now() };
  }

  private async flag(tx: TenantScope, record: ReturnRecord): Promise<void> {
    if (record.conflictAt !== null) return;
    await this.change(tx, record, { conflictAt: this.ports.now() });
    await this.ports.journal.conflicted(tx, record);
    await this.ports.signals.conflicted(tx, record);
  }

  private async change(tx: TenantScope, { id, state }: ReturnRecord, patch: Patch): Promise<void> {
    if (await this.ports.returns.change(tx, id, state, patch)) return;
    throw new Error(`Return ${id} left "${state}" without the lock of its order`);
  }
}
