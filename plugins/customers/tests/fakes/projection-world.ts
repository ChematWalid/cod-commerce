import {
  CUSTOMER_STATUS_GROUPS,
  type CodOrderState,
  collectedCashOf,
  type GoodsFacts,
  type TenantScope,
  toBusinessId,
} from '@cod/shared';
import { CustomerProjection, type ProjectionOutcome } from '../../application/customer-projection.service';
import type {
  BuyerBanPort,
  BuyerOrdersPort,
  CustomerBusinesses,
  CustomerStore,
  CustomerTransactions,
} from '../../application/ports/customer-projection.port';
import type { BuyerCounts, PhoneStanding } from '../../domain/customer-row';

type ParcelEnding = Omit<GoodsFacts, 'status'>;

const NO_ENDING: ParcelEnding = { deliveredAt: null, returnedAt: null, lostAt: null };

interface FakeOrder {
  readonly id: string;
  readonly businessId: string;
  phone: string;
  state: CodOrderState;
  total: number;
  readonly createdAt: Date;
  statusSince: Date;
  ending: ParcelEnding;
}

const cashOf = ({ state: status, total, ending }: FakeOrder): number =>
  collectedCashOf({ ...ending, status, total, exchangeCredit: null, acceptedTotal: null, returnedCash: null });

/** A delivery's transaction: the locks it took are released when it ends. */
type TxScope = TenantScope & { readonly releases: (() => void)[] };

const isIn = (group: keyof typeof CUSTOMER_STATUS_GROUPS, state: CodOrderState): boolean =>
  CUSTOMER_STATUS_GROUPS[group].includes(state);

/** Sums `orders` the way order-intake's reader does in SQL, from the same status groups. */
function countsOf(orders: readonly FakeOrder[]): BuyerCounts | null {
  const latest = orders.at(-1);
  if (latest === undefined) return null;
  const count = (group: keyof typeof CUSTOMER_STATUS_GROUPS) => orders.filter((o) => isIn(group, o.state)).length;
  const returned = orders.filter((o) => isIn('returned', o.state)).map((o) => o.statusSince.getTime());
  return {
    ordersCount: orders.length,
    inProgressCount: count('inProgress'),
    deliveredCount: count('delivered'),
    returnedCount: count('returned'),
    canceledCount: count('cancelled'),
    spent: orders.reduce((sum, order) => sum + cashOf(order), 0),
    firstOrderAt: orders[0]?.createdAt ?? latest.createdAt,
    lastOrderAt: latest.createdAt,
    lastReturnedAt: returned.length === 0 ? null : new Date(Math.max(...returned)),
    storeIds: ['1'],
    name: 'Buyer',
    wilayaCode: '16',
    communeOns: 1601,
  };
}

/**
 * The projection over in-memory orders, bans and customer rows. Row locks are real promises released when the
 * delivery's transaction ends, so a writer that read before the lock would show in `calls()`.
 */
export function projectionWorld(options: { failingBusiness?: string; failingPhone?: string } = {}) {
  let cursor: string | undefined;
  const rebuilt: string[] = [];
  const runs: string[] = [];
  /** The fake clock of the rebuild's budget: each business takes `tick` ms. */
  let nowMs = 0;
  let tick = 0;
  const orders: FakeOrder[] = [];
  const bans = new Map<string, PhoneStanding>();
  const rows = new Map<string, Record<string, unknown>>();
  const locks = new Map<string, Promise<void>>();
  /** When each row was last locked, as `updatedAt` is; kept apart so rows of two worlds compare equal. */
  const touched = new Map<string, number>();
  const calls: string[] = [];
  const failures: string[] = [];
  let clock = Date.parse('2026-12-01T00:00:00Z');
  const keyOf = (scope: TenantScope, phone: string) => `${scope.businessId}:${phone}`;
  const ownOrders = (scope: TenantScope, phone: string) =>
    orders.filter((o) => o.businessId === scope.businessId && o.phone === phone);
  const failIf = (scope: TenantScope) => {
    if (scope.businessId === options.failingBusiness) throw new Error('database unavailable');
  };

  const buyerOrders: Pick<BuyerOrdersPort, 'statsOf' | 'phoneOf' | 'phonesAfter'> = {
    statsOf: (scope, phone) => {
      calls.push('stats');
      if (phone === options.failingPhone) return Promise.reject(new Error('bad row'));
      return Promise.resolve(countsOf(ownOrders(scope, phone)));
    },
    phoneOf: (scope, id) =>
      Promise.resolve(orders.find((o) => o.id === id && o.businessId === scope.businessId)?.phone ?? null),
    phonesAfter: (scope, after, limit) => {
      nowMs += tick;
      failIf(scope);
      const phones = [...new Set(orders.filter((o) => o.businessId === scope.businessId).map((o) => o.phone))].sort();
      return Promise.resolve(phones.filter((phone) => after === null || phone > after).slice(0, limit));
    },
  };
  const buyerBans: Pick<BuyerBanPort, 'standingOf'> = {
    standingOf: (scope, phone) => Promise.resolve(bans.get(keyOf(scope, phone)) ?? null),
  };
  const store: CustomerStore = {
    lock: async (scope, phone) => {
      calls.push('lock');
      const key = keyOf(scope, phone);
      const previous = locks.get(key);
      let release = (): void => undefined;
      locks.set(key, new Promise<void>((resolve) => (release = resolve)));
      (scope as TxScope).releases.push(release);
      await previous;
      touched.set(key, Date.now());
      if (!rows.has(key))
        rows.set(key, {
          phoneE164: phone,
          name: null,
          ordersCount: 0,
          internalNote: '',
          isBanned: false,
          banReason: null,
          bannedAt: null,
        });
    },
    writeCounters: (scope, phone, patch) => {
      calls.push('counters');
      rows.set(keyOf(scope, phone), { ...rows.get(keyOf(scope, phone)), ...patch });
      return Promise.resolve();
    },
    writeStanding: (scope, phone, patch) => {
      rows.set(keyOf(scope, phone), { ...rows.get(keyOf(scope, phone)), ...patch });
      return Promise.resolve();
    },
    clearIdleContact: (scope, phone) => {
      const row = rows.get(keyOf(scope, phone));
      if (row !== undefined && row['isBanned'] === false && row['internalNote'] === '')
        rows.set(keyOf(scope, phone), { ...row, name: null, wilayaCode: null, communeOns: null });
      return Promise.resolve();
    },
    untouchedSince: (scope, since, after, limit) => {
      const prefix = `${scope.businessId}:`;
      const phones = [...touched.entries()]
        .filter(([key, at]) => key.startsWith(prefix) && at < since.getTime())
        .map(([key]) => key.slice(prefix.length))
        .filter((phone) => after === null || phone > after)
        .sort();
      return Promise.resolve(phones.slice(0, limit));
    },
  };
  const transactions: CustomerTransactions = {
    run: async (scope, work) => {
      const tx: TxScope = { ...scope, releases: [] };
      try {
        return await work(tx);
      } finally {
        for (const release of tx.releases) release();
      }
    },
  };
  const businesses: CustomerBusinesses = {
    after: (afterId) =>
      Promise.resolve(
        [...new Set(orders.map((o) => o.businessId))]
          .sort()
          .filter((id) => afterId === undefined || id > afterId)
          .map((id) => ({ businessId: toBusinessId(id) })),
      ),
  };
  const projection = new CustomerProjection({
    orders: buyerOrders,
    bans: buyerBans,
    customers: store,
    transactions,
    businesses,
    cursor: {
      get: () => Promise.resolve(cursor),
      set: (id) => {
        cursor = id;
        return Promise.resolve();
      },
    },
    signals: {
      rebuildBusiness: (outcome) => rebuilt.push(outcome),
      rebuildRun: (outcome) => runs.push(outcome),
    },
    now: () => nowMs,
    onRebuildFailure: (scope) => failures.push(scope.businessId),
  });

  return {
    projection,
    /** One delivery's transaction: its row locks are released when `work` ends. */
    inTransaction: (scope: TenantScope, work: (tx: TenantScope) => Promise<void>): Promise<void> =>
      transactions.run(scope, work),
    /** A delivery of an order event, in its own transaction. */
    orderChanged: (scope: TenantScope, id: string): Promise<ProjectionOutcome> =>
      transactions.run(scope, (tx) => projection.orderChanged(tx, id)),
    /** A delivery of a ban event, in its own transaction. */
    banChanged: (scope: TenantScope, phone: string): Promise<void> =>
      transactions.run(scope, (tx) => projection.banChanged(tx, phone)),
    place: (scope: TenantScope, phone: string, state: CodOrderState, total = 9100): string => {
      clock += 60_000;
      const id = String(orders.length + 1);
      orders.push({
        id,
        businessId: scope.businessId,
        phone,
        state,
        total,
        createdAt: new Date(clock),
        statusSince: new Date(clock),
        ending: NO_ENDING,
      });
      return id;
    },
    move: (id: string, state: CodOrderState): void => {
      const order = orders.find((o) => o.id === id);
      if (order === undefined) throw new Error(`no order ${id}`);
      clock += 60_000;
      order.state = state;
      order.statusSince = new Date(clock);
    },
    /** Its parcel ended, or with no `ending` that end was wrong; the order's own state stays. */
    endParcel: (id: string, ending: Partial<ParcelEnding> = {}): void => {
      const order = orders.find((o) => o.id === id);
      if (order === undefined) throw new Error(`no order ${id}`);
      order.ending = { ...NO_ENDING, ...ending };
    },
    /** An order edit (D4310): its buyer's phone or its total changed. */
    edit: (id: string, change: { phone?: string; total?: number }): void => {
      const order = orders.find((o) => o.id === id);
      if (order === undefined) throw new Error(`no order ${id}`);
      if (change.phone !== undefined) order.phone = change.phone;
      if (change.total !== undefined) order.total = change.total;
    },
    ban: (scope: TenantScope, phone: string, standing: PhoneStanding) => bans.set(keyOf(scope, phone), standing),
    unban: (scope: TenantScope, phone: string) => bans.delete(keyOf(scope, phone)),
    noteOn: (scope: TenantScope, phone: string, note: string) =>
      rows.set(keyOf(scope, phone), { ...rows.get(keyOf(scope, phone)), internalNote: note }),
    rowOf: (scope: TenantScope, phone: string) => rows.get(keyOf(scope, phone)),
    rows: () => Object.fromEntries([...rows.entries()].sort()),
    orderIds: () => orders.map((o) => o.id),
    scopeOfOrder: (id: string): TenantScope => ({
      businessId: toBusinessId(orders.find((o) => o.id === id)?.businessId ?? '0'),
    }),
    calls: () => [...calls],
    failures: () => [...failures],
    /** The rebuild's outcomes, one per business, in order. */
    rebuilt: () => [...rebuilt],
    /** How each rebuild run ended, in order. */
    runs: () => [...runs],
    cursor: () => cursor,
    /** Each business takes `ms` of the fake clock. */
    slowBusinesses: (ms: number) => {
      tick = ms;
    },
  };
}
