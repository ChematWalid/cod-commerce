import type { CollectionPorts } from '../../application/collections/collection-ports';
import type { Collection, NewCollection } from '../../domain/collections/collection';
import { cashOf, heldKeyOf, type HeldOrder, periodOf } from '../../domain/collections/coverage';
import type { CollectionOutcome } from '../../domain/ports/collection-events.port';
import { chargeWorld } from './charge-world';

export interface FakeHeld extends HeldOrder {
  readonly carrierAccountId: string;
  readonly payoutState: string | null;
  readonly isDisputed: boolean;
  readonly hasEndedParcel: boolean;
}

const fingerprintOf = (orders: readonly HeldOrder[]): string =>
  orders.map(({ id, amount }) => `${id}:${String(amount)}`).join() || 'none';

const totalsOf = (orders: readonly HeldOrder[], all = orders) => ({
  ...{ amount: cashOf(orders), orderCount: orders.length, fingerprint: fingerprintOf(all) },
});

export function collectionWorld() {
  const world = chargeWorld();
  const { nextId } = world.wallets.ports;
  const orders = new Map<string, FakeHeld>();
  const saved = new Map<string, Collection>();
  const covered = new Map<string, NewCollection>();
  const events: [string, NewCollection][] = [];
  const outcomes: (CollectionOutcome | 'held-changed')[] = [];
  const steps: string[] = [];

  const deliver = (carrierAccountId: string, amount: number, change: Partial<FakeHeld> = {}): string => {
    const id = nextId();
    const plain = { storeId: '5', orderNumber: `N${id}`, endedAt: new Date('2026-12-10T10:00:00Z'), endId: `9${id}` };
    orders.set(id, {
      id,
      carrierAccountId,
      amount,
      ...plain,
      payoutState: null,
      isDisputed: false,
      hasEndedParcel: true,
      ...change,
    });
    return id;
  };
  const heldOf = (carrierAccountId: string): FakeHeld[] =>
    [...orders.values()].filter((held) => held.carrierAccountId === carrierAccountId && held.payoutState === null);
  const change = (id: string, facts: Partial<FakeHeld>): void => {
    const order = orders.get(id);
    if (order === undefined) throw new Error(`no order ${id}`);
    orders.set(id, { ...order, ...facts });
  };
  const keyOf = (carrierAccountId: string): string =>
    heldKeyOf(fingerprintOf(heldOf(carrierAccountId)), world.openOf(carrierAccountId));

  const cash: CollectionPorts['cash'] = {
    heldByCarrier: () =>
      Promise.resolve(
        [...new Set([...orders.values()].map(({ carrierAccountId }) => carrierAccountId))]
          .filter((id) => heldOf(id).length > 0)
          .map((id) => ({
            ...{ carrierAccountId: id, ...totalsOf(heldOf(id)) },
            oldestAt: periodOf(heldOf(id)).startDate ?? new Date(0),
          })),
      ),
    heldBy: (_scope, id, before) => {
      const all = heldOf(id);
      return Promise.resolve(totalsOf(before === undefined ? all : all.filter(({ endedAt }) => endedAt < before), all));
    },
    heldOrders: (_scope, id, { endedBefore, limit }) =>
      Promise.resolve({
        orders: heldOf(id)
          .filter(({ endedAt }) => endedBefore === undefined || endedAt < endedBefore)
          .slice(0, limit),
        nextAfterId: null,
      }),
    disputed: (_scope, id) =>
      Promise.resolve(
        [...orders.values()].filter(
          (held) =>
            held.isDisputed && held.payoutState === null && (id ?? held.carrierAccountId) === held.carrierAccountId,
        ),
      ),
    heldWithoutEnd: (_scope, id) => Promise.resolve(heldOf(id).filter(({ endId }) => endId === null)),
    uncollectable: (_scope, id) =>
      Promise.resolve(
        [...orders.values()].filter(
          (held) =>
            !held.hasEndedParcel &&
            held.payoutState === null &&
            (id ?? held.carrierAccountId) === held.carrierAccountId,
        ),
      ),
    lockAllHeld: (_tx, id) => {
      steps.push('orders');
      return Promise.resolve({ orders: heldOf(id), fingerprint: fingerprintOf(heldOf(id)) });
    },
    lockOrders: (_tx, ids) => Promise.resolve(void steps.push(`orders ${ids.join()}`)),
    mark: (_tx, ids, payoutState) => {
      for (const id of ids) change(id, { payoutState });
      return Promise.resolve();
    },
  };

  const standing = (id: string): readonly string[] =>
    saved.get(id)?.undoneAt === null ? (covered.get(id)?.orders ?? []).map((order) => order.id) : [];

  const collections: CollectionPorts['collections'] = {
    insert: (_tx, collection) => {
      const id = nextId();
      const { orders: ofIt, note = null, actorId } = collection;
      covered.set(id, collection);
      saved.set(id, {
        ...{
          ...collection,
          id,
          note,
          actorId: actorId === undefined ? null : String(actorId),
          orderCount: ofIt.length,
        },
        ...{ ...periodOf(ofIt), undoneAt: null, undoneById: null, undoNote: null },
      });
      return Promise.resolve(id);
    },
    find: (_scope, id) => Promise.resolve(saved.get(id) ?? null),
    lock: (_tx, id) => {
      steps.push('collection');
      return Promise.resolve(saved.get(id) ?? null);
    },
    newestFirst: () => Promise.resolve({ rows: [...saved.values()].reverse(), nextAfterId: null }),
    recapByCarrier: (_scope, since) =>
      Promise.resolve(
        [...new Set([...saved.values()].map(({ carrierAccountId }) => carrierAccountId))].map((carrierAccountId) => {
          const real = [...saved.values()].filter(
            (one) => one.carrierAccountId === carrierAccountId && one.undoneAt === null && !one.isOpeningBalance,
          );
          const receivedSince = real
            .filter(({ createdAt }) => createdAt >= since)
            .reduce((sum, { receivedAmount }) => sum + receivedAmount, 0);
          return { carrierAccountId, receivedSince, latest: real.at(-1) ?? null };
        }),
      ),
    hasOpeningBalance: (_scope, id) =>
      Promise.resolve(
        [...saved.values()].some((one) => one.carrierAccountId === id && one.isOpeningBalance && one.undoneAt === null),
      ),
    standingOrderIds: (_scope, id) => Promise.resolve(standing(id)),
    undo: (_tx, { id, at, note }) => {
      const collection = saved.get(id);
      if (collection !== undefined) saved.set(id, { ...collection, undoneAt: at, undoNote: note });
      return Promise.resolve();
    },
  };

  const ports: CollectionPorts = {
    ...world.ports,
    cash,
    collections,
    wallets: world.wallets.ports.wallets,
    lock: {
      hold: (_tx, id) => {
        if (steps.at(-1) !== `carrier ${id}`) steps.push(`carrier ${id}`);
        return Promise.resolve();
      },
    },
    ends: {
      endIdOf: (_tx, { id }) => {
        steps.push(`end ${id}`);
        if (orders.get(id)?.hasEndedParcel === false) return Promise.resolve(null);
        change(id, { endId: `8${id}` });
        return Promise.resolve(`8${id}`);
      },
    },
    events: { recorded: (_tx, id, collection) => Promise.resolve(void events.push([id, collection])) },
    signals: {
      traced: (_step, work) => work(),
      done: (_tx, outcome) => Promise.resolve(void outcomes.push(outcome)),
      parcelEndUnknown: () => undefined,
      heldChanged: () => void outcomes.push('held-changed'),
    },
  };

  return { ...world, ports, deliver, change, heldOf, keyOf, orders, saved, covered, events, outcomes, steps };
}
