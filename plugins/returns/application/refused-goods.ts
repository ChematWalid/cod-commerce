import { ACCEPTANCE_ERROR_CODES as A, returnedUnitIdOf, type TenantScope, type UndoneReturn } from '@cod/shared';
import { type AcceptancePlan, acceptancePlanOf } from '../domain/acceptance';
import { AcceptanceContradictedError, ReturnRefusalError } from '../domain/errors';
import { newReturnOf } from '../domain/opening';
import type { AcceptedParcels, UndoneStockPreview } from '../domain/ports/acceptance.port';
import type { ReturnedOrder, ReturnJournal } from '../domain/ports/returned-orders.port';
import type { ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { totalsOf } from '../domain/split';
import type { ExpectedUnits } from '../domain/units';
import type { FoundOrder } from './acceptance-standing';
import type { ReturnReversal } from './return-reversal';

export interface RefusedGoodsPorts {
  readonly returns: ReturnsStore;
  readonly journal: Pick<ReturnJournal, 'moved'>;
  readonly parcels: Pick<AcceptedParcels, 'takenOf'>;
  readonly stock: UndoneStockPreview;
  readonly now: () => Date;
}

export interface GoodsChange {
  readonly kept: ReadonlyMap<string, number>;
  readonly reverseReturnIds: readonly string[];
  readonly mayReverse: boolean;
  readonly actorId: number | null;
}

export interface ChangedGoods {
  readonly refusedReturnId: string | null;
  readonly reversed: readonly ReturnRecord[];
}

const isOpenRefused = ({ kind, state }: ReturnRecord): boolean => kind === 'refused' && state === 'open';

const areSame = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((id) => right.includes(id));

const unitsKey = (units: readonly ExpectedUnits[]): string =>
  units
    .map((unit) => `${returnedUnitIdOf(unit)}:${String(unit.quantity)}`)
    .sort()
    .join();

/** Brings an order's returns in line with what the buyer refused (D6608 to D6611). The order is locked by the caller. */
export class RefusedGoods {
  constructor(
    private readonly ports: RefusedGoodsPorts,
    private readonly reversal: Pick<ReturnReversal, 'reverse'>,
  ) {}

  async follow(tx: TenantScope, { order, returns }: FoundOrder, change: GoodsChange): Promise<ChangedGoods> {
    const first = acceptancePlanOf(order.items, change.kept, returns, order.endId);
    const reversed = await this.reversed(tx, { order, returns }, first, change);
    const standing = reversed.length === 0 ? returns : await this.ports.returns.ofOrder(tx, order.id);
    const plan = reversed.length === 0 ? first : acceptancePlanOf(order.items, change.kept, standing, order.endId);
    if (plan.contradicted.length > 0)
      throw new Error(`The returns of order ${order.id} still contradict what was kept`);
    for (const mark of plan.marks) await this.ports.returns.markRefused(tx, mark);
    const refusedReturnId = await this.bringBack(tx, order, { open: standing.find(isOpenRefused), plan, change });
    return { refusedReturnId, reversed };
  }

  private async reversed(
    tx: TenantScope,
    { order, returns }: FoundOrder,
    { contradicted }: AcceptancePlan,
    { reverseReturnIds, mayReverse, actorId }: GoodsChange,
  ): Promise<readonly ReturnRecord[]> {
    const records = returns.filter(({ id }) => contradicted.includes(id));
    if (!areSame(contradicted, reverseReturnIds)) {
      const undone = await this.ports.stock.of(tx, order.storeId, await this.undoneOf(tx, records));
      throw new AcceptanceContradictedError(undone, mayReverse);
    }
    if (records.length > 0 && !mayReverse) throw new ReturnRefusalError(A.FORBIDDEN);
    const reversed: ReturnRecord[] = [];
    for (const record of records) {
      reversed.push(await this.reversal.reverse(tx, record, { endId: null, staff: { actorId } }));
    }
    return reversed;
  }

  private async undoneOf(tx: TenantScope, records: readonly ReturnRecord[]): Promise<UndoneReturn[]> {
    const undone: UndoneReturn[] = [];
    for (const { id, kind } of records) {
      undone.push({ id, kind, ...totalsOf(await this.ports.returns.linesOf(tx, id)) });
    }
    return undone;
  }

  private async bringBack(
    tx: TenantScope,
    order: ReturnedOrder,
    {
      open,
      plan: { comingBack },
      change: { actorId },
    }: { readonly open: ReturnRecord | undefined; readonly plan: AcceptancePlan; readonly change: GoodsChange },
  ): Promise<string | null> {
    if (open !== undefined) {
      if (unitsKey(open.items) === unitsKey(comingBack)) return open.id;
      await this.voided(tx, open, actorId);
    }
    return comingBack.length === 0 ? null : this.opened(tx, order, comingBack, actorId);
  }

  private async voided(tx: TenantScope, open: ReturnRecord, actorId: number | null): Promise<void> {
    if (!(await this.ports.returns.change(tx, open.id, 'open', { state: 'void' }))) {
      throw new Error(`Return ${open.id} left "open" without the lock of its order`);
    }
    await this.ports.journal.moved(tx, { ...open, state: 'void' }, { actorId });
  }

  private async opened(
    tx: TenantScope,
    order: ReturnedOrder,
    items: readonly ExpectedUnits[],
    openedById: number | null,
  ): Promise<string> {
    const parcelId = await this.ports.parcels.takenOf(tx, order.id);
    const opening = { kind: 'refused', openedAt: this.ports.now(), openedById, parcelId } as const;
    const record = await this.ports.returns.insert(tx, { ...newReturnOf(order, items), ...opening });
    await this.ports.journal.moved(tx, record, { actorId: openedById });
    return record.id;
  }
}
