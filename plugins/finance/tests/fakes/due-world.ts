import type { DuePorts } from '../../application/dues/due-ports';
import type { Compensation, LostParcel } from '../../domain/dues/compensation';
import type { Due, DueEntry, NewDueEntry } from '../../domain/dues/due';
import type { RefundOrder } from '../../domain/dues/proposal';
import type { ReturnedGoodsRefund } from '../../domain/ports/refund-sources.port';
import { chargeWorld } from './charge-world';

export const DAY = new Date('2026-12-10T10:00:00Z');

export const refundOrder = (id: string, change: Partial<RefundOrder> = {}): RefundOrder => ({
  ...{ id, storeId: '5', status: 'Delivered', statusSince: DAY, total: 3_500, acceptedTotal: null },
  ...{ returnedCash: null, exchangeCredit: null, dispatchedAt: DAY, deliveredAt: DAY, returnedAt: null, lostAt: null },
  ...change,
});

export interface Facts {
  readonly family: readonly RefundOrder[];
  readonly returns?: Readonly<Record<string, readonly ReturnedGoodsRefund[]>>;
  readonly standing?: readonly string[];
}

type MoneyWorld = Pick<ReturnType<typeof chargeWorld>, 'wallets' | 'ports'>;

export function dueWorld({ wallets, ports: money }: MoneyWorld = chargeWorld()) {
  const { nextId } = wallets.ports;
  const dues: Due[] = [];
  const compensations: (Compensation & Pick<LostParcel, 'endId'>)[] = [];
  const entries: DueEntry[] = [];
  const locked: (readonly string[])[] = [];
  const stores: (string | undefined)[] = [];
  const goodsCosts = new Map<string, number | null>();
  let dueLocked: (() => unknown) | undefined;
  let facts: Facts = { family: [] };
  let changedMeanwhile: Facts | undefined;
  let familyLocked: (() => void) | undefined;

  const append = (dueId: string, { actorId, ...entry }: NewDueEntry): string => {
    const id = nextId();
    const plain = { walletId: null, method: null, correctsId: null, note: null };
    entries.push({ ...plain, ...entry, id, dueId, actorId: actorId === undefined ? null : String(actorId) });
    return id;
  };
  const open = (change: Partial<Due> = {}): Due => {
    const due: Due = {
      ...{ id: nextId(), kind: 'buyer-refund', storeId: '5', codOrderId: '10', returnId: null, dueAt: DAY },
      ...change,
    };
    dues.push(due);
    return due;
  };
  const refundOf = ({ codOrderId, returnId }: Pick<Due, 'codOrderId' | 'returnId'>): Due | null =>
    dues.find((due) => due.codOrderId === codOrderId && due.returnId === returnId) ?? null;
  const compensated = (id: string): Compensation | null => compensations.find((one) => one.id === id) ?? null;
  const openCompensation = ({ lostAt, ...parcel }: LostParcel) => {
    const found = compensations.find(({ endId }) => endId === parcel.endId);
    if (found !== undefined) return { compensation: found, isNew: false };
    const compensation = {
      ...parcel,
      id: nextId(),
      kind: 'carrier-compensation',
      returnId: null,
      dueAt: lostAt,
    } as const;
    compensations.push(compensation);
    return { compensation, isNew: true };
  };
  const entriesOf = (id: string): readonly DueEntry[] => entries.filter(({ dueId }) => dueId === id);

  const ports: DuePorts = {
    keys: wallets.ports.keys,
    ledger: wallets.ports.ledger,
    lock: money.lock,
    charges: money.charges,
    costs: { ofOrders: () => Promise.resolve(goodsCosts) },
    activity: {
      record: (caller, change, id, { storeId } = {}) => {
        stores.push(storeId);
        return wallets.ports.activity.record(caller, change, id);
      },
    },
    dues: {
      findRefund: (_scope, id) => Promise.resolve(dues.find((due) => due.id === id) ?? null),
      refundsOfOrders: (_scope, orderIds) =>
        Promise.resolve({
          refunds: dues.filter(({ codOrderId }) => orderIds.includes(codOrderId)),
          entries: [...entries],
        }),
      lockRefund: (_tx, id) => Promise.resolve(dues.find((due) => due.id === id) ?? null),
      lockRefundOf: (_tx, refund) => Promise.resolve(refundOf(refund)),
      openRefund: (_tx, refund) => Promise.resolve(open(refund)),
      entriesOf: (_scope, id) => Promise.resolve(entriesOf(id)),
      append: (_tx, due, entry) => Promise.resolve(append(due.id, entry)),
      oldestFirst: (_scope, _state, { limit }) =>
        Promise.resolve({ refunds: dues.slice(0, limit), entries: [...entries] }),
      leftIn: () => Promise.resolve(0n),
      openCompensation: (_tx, lost) => Promise.resolve(openCompensation(lost)),
      findCompensation: (_scope, id) => Promise.resolve(compensated(id)),
      lockCompensation: async (_tx, id) => {
        const work = dueLocked;
        dueLocked = undefined;
        await work?.();
        return compensated(id);
      },
      compensationsOldestFirst: (_scope, _asked, { limit }) =>
        Promise.resolve({ compensations: compensations.slice(0, limit), entries: [...entries] }),
      leftInCompensations: () => Promise.resolve(0n),
    },
    sources: {
      familiesOf: (_scope, ids) =>
        Promise.resolve(new Map(facts.family.length === 0 ? [] : ids.map((id) => [id, facts.family]))),
      lockOrders: (_tx, ids) => {
        locked.push(ids);
        facts = changedMeanwhile ?? facts;
        familyLocked?.();
        return Promise.resolve();
      },
      refundsOfReturns: (_scope, id) => Promise.resolve(facts.returns?.[id] ?? []),
      creditStands: (_scope, id) => Promise.resolve(facts.standing?.includes(id) ?? false),
      orderNumbersOf: (_scope, ids) => Promise.resolve(new Map(ids.map((id) => [id, `N-${id}`]))),
    },
  };

  const owed = (amount: number): Due => {
    const due = open();
    append(due.id, { kind: 'proposal', amount, occurredAt: DAY });
    return due;
  };
  const nowThat = (change: Facts): void => {
    facts = change;
  };
  const whenLocked = (change: Facts, work?: () => void): void => {
    changedMeanwhile = change;
    familyLocked = work;
  };
  const whenDueLocked = (work: () => unknown): void => {
    dueLocked = work;
  };
  const told = () =>
    dues.map((due) => [due.codOrderId, due.returnId, ...entriesOf(due.id).map(({ amount }) => amount)]);

  return {
    wallets,
    ports,
    dues,
    compensations,
    goodsCosts,
    whenDueLocked,
    entries,
    entriesOf,
    locked,
    stores,
    open,
    owed,
    append,
    nowThat,
    whenLocked,
    told,
  };
}
