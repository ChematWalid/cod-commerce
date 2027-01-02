import type { PayoutState } from '@cod/shared';
import type { ChargePorts } from '../../application/charges/charge-ports';
import type { CollectionPorts } from '../../application/collections/collection-ports';
import type { Collection, NewCollection } from '../../domain/collections/collection';
import { cashOf, heldKeyOf, type HeldOrder, periodOf } from '../../domain/collections/coverage';
import { ParcelEndUnknownError } from '../../domain/errors';
import type { CollectionOutcome, VoidedEndEffect } from '../../domain/ports/collection-events.port';
import { chargeWorld } from './charge-world';

export interface FakeHeld extends HeldOrder {
  readonly carrierAccountId: string;
  readonly payoutState: PayoutState | null;
  readonly isDisputed: boolean;
  readonly isEndKnown: boolean;
}

const fingerprintOf = (orders: readonly FakeHeld[]): string =>
  orders.map(({ id, amount, endedAt, isDisputed }) => [id, amount, endedAt.getTime(), isDisputed].join(':')).join() ||
  'none';

const totalsOf = (orders: readonly FakeHeld[], all = orders) => ({
  ...{ amount: cashOf(orders), orderCount: orders.length, fingerprint: fingerprintOf(all) },
});

const byNewest = (left: Collection, right: Collection): number =>
  right.occurredAt.getTime() - left.occurredAt.getTime() || Number(right.id) - Number(left.id);

export function collectionWorld() {
  const world = chargeWorld();
  const { nextId } = world.wallets.ports;
  const orders = new Map<string, FakeHeld>();
  const saved = new Map<string, Collection>();
  const covered = new Map<string, NewCollection>();
  const outcomes: (CollectionOutcome | VoidedEndEffect | 'held-changed')[] = [];
  const steps: string[] = [];
  const road: number[] = [];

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
      isEndKnown: true,
      ...change,
    });
    return id;
  };
  const heldOf = (carrierAccountId: string): FakeHeld[] =>
    [...orders.values()].filter(
      (held) => held.carrierAccountId === carrierAccountId && held.payoutState === null && held.amount > 0,
    );
  const change = (id: string, facts: Partial<FakeHeld>): void => {
    const order = orders.get(id);
    if (order === undefined) throw new Error(`no order ${id}`);
    orders.set(id, { ...order, ...facts });
  };
  const keyOf = (carrierAccountId: string): string =>
    heldKeyOf(fingerprintOf(heldOf(carrierAccountId)), world.chargesOf(carrierAccountId));

  let meanwhile: (() => Promise<unknown>) | undefined;
  const whileNextLockWaits = (work: () => Promise<unknown>): void => {
    meanwhile = work;
  };
  const locked = async (step: string): Promise<void> => {
    const work = meanwhile;
    meanwhile = undefined;
    await work?.();
    if (steps.at(-1) !== step) steps.push(step);
  };

  const cash: CollectionPorts['cash'] = {
    heldByCarrier: () =>
      Promise.resolve(
        [...new Set([...orders.values()].map(({ carrierAccountId }) => carrierAccountId))]
          .filter((id) => heldOf(id).length > 0)
          .map((id) => ({
            ...{ carrierAccountId: id, ...totalsOf(heldOf(id)) },
            oldestAt: periodOf(heldOf(id)).startDate ?? new Date(0),
            disputed: totalsOf(heldOf(id).filter(({ isDisputed }) => isDisputed)),
          })),
      ),
    heldBy: (_scope, id, before) => {
      const all = heldOf(id);
      return Promise.resolve(totalsOf(before === undefined ? all : all.filter(({ endedAt }) => endedAt < before), all));
    },
    allHeld: (_scope, id) => Promise.resolve(heldOf(id)),
    heldOrders: (_scope, id, { endedBefore, limit }) =>
      Promise.resolve({
        orders: heldOf(id)
          .filter(({ endedAt }) => endedBefore === undefined || endedAt < endedBefore)
          .slice(0, limit),
        nextAfterId: null,
      }),
    heldWithoutEnd: (_scope, id) => Promise.resolve(heldOf(id).filter(({ endId }) => endId === null)),
    onTheRoad: () =>
      Promise.resolve({ amount: road.reduce((sum, amount) => sum + amount, 0), orderCount: road.length }),
    lockAllHeld: (_tx, id) => {
      steps.push('orders');
      return Promise.resolve({ orders: heldOf(id), totals: totalsOf(heldOf(id)) });
    },
    lockOrders: (_tx, ids) => locked(`orders ${ids.join()}`),
    mark: (_tx, ids, payoutState) => {
      for (const id of ids) change(id, { payoutState });
      return Promise.resolve();
    },
  };

  const released = new Set<string>();
  const coverageOf = (collectionId: string) =>
    (covered.get(collectionId)?.orders ?? []).map(({ id: codOrderId, endId, storeId, amount }) => ({
      ...{ id: `${collectionId}:${codOrderId}`, collectionId, codOrderId, endId, storeId, amount },
      isUnpaid: covered.get(collectionId)?.unpaidOrderIds.has(codOrderId) ?? false,
    }));
  const standing = (id: string) =>
    saved.get(id)?.undoneAt === null ? coverageOf(id).filter((row) => !released.has(row.id)) : [];
  const chargesOfCollection = (id: string) => {
    const rows = new Set(coverageOf(id).map((row) => row.id));
    const owedBack = world.entries.filter(
      ({ kind, coverageId = '' }) => kind === 'payout-owed-back' && rows.has(coverageId),
    );
    const corrected = new Set(owedBack.map((entry) => entry.id));
    return world.entries.filter(
      (entry) =>
        (entry.kind === 'settled-by-collection' && entry.collectionId === id) ||
        owedBack.includes(entry) ||
        (entry.kind === 'payout-owed-back-correction' && corrected.has(entry.aboutEntryId ?? '')),
    );
  };

  const standingOf = (carrierId: string) =>
    [...saved.values()].filter(({ carrierAccountId, undoneAt }) => carrierAccountId === carrierId && undoneAt === null);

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
    newestFirst: () => Promise.resolve([...saved.values()].sort(byNewest)),
    recapByCarrier: (_scope, since) =>
      Promise.resolve(
        [...new Set([...saved.values()].map(({ carrierAccountId }) => carrierAccountId))].map((carrierAccountId) => {
          const real = standingOf(carrierAccountId).filter(({ isOpeningBalance }) => !isOpeningBalance);
          const receivedSince = real
            .filter(({ occurredAt }) => occurredAt >= since)
            .reduce((sum, { receivedAmount }) => sum + receivedAmount, 0);
          return { carrierAccountId, receivedSince, latest: real.sort(byNewest)[0] ?? null };
        }),
      ),
    hasOpeningBalance: (_scope, id) => Promise.resolve(standingOf(id).some(({ isOpeningBalance }) => isOpeningBalance)),
    hasPayout: (_scope, id) => Promise.resolve(standingOf(id).some(({ isOpeningBalance }) => !isOpeningBalance)),
    standingOrderIds: (_scope, id) => Promise.resolve(standing(id).map(({ codOrderId }) => codOrderId)),
    standingCoverageOf: (_scope, { codOrderId, endId }) =>
      Promise.resolve(
        [...saved.keys()].flatMap(standing).find((row) => row.codOrderId === codOrderId && row.endId === endId) ?? null,
      ),
    release: (_tx, id) => Promise.resolve(void released.add(id)),
    undo: (_tx, { id, at, note }) => {
      const collection = saved.get(id);
      if (collection !== undefined) saved.set(id, { ...collection, undoneAt: at, undoNote: note });
      return Promise.resolve();
    },
  };

  const ports: CollectionPorts & ChargePorts = {
    ...world.ports,
    charges: { ...world.ports.charges, ofCollection: (_scope, id) => Promise.resolve(chargesOfCollection(id)) },
    cash,
    collections,
    wallets: world.wallets.ports.wallets,
    lock: {
      hold: (_tx, id) => locked(`carrier ${id}`),
    },
    ends: {
      giveIds: (_tx, inIdOrder) => {
        steps.push(...inIdOrder.map(({ id }) => `end ${id}`));
        const unknown = inIdOrder.filter(({ id }) => orders.get(id)?.isEndKnown === false);
        if (unknown.length > 0) return Promise.reject(new ParcelEndUnknownError(unknown));
        for (const { id } of inIdOrder) change(id, { endId: `8${id}` });
        return Promise.resolve();
      },
    },
    signals: {
      corrected: () => Promise.resolve(),
      traced: (_tx, _step, work) => work(),
      done: (_tx, outcome) => Promise.resolve(void outcomes.push(outcome)),
      heldChanged: () => void outcomes.push('held-changed'),
      endVoided: (_tx, effect) => Promise.resolve(void outcomes.push(effect)),
    },
  };

  return {
    ...world,
    ports,
    deliver,
    change,
    heldOf,
    keyOf,
    orders,
    saved,
    covered,
    coverageOf,
    released,
    outcomes,
    steps,
    road,
    whileNextLockWaits,
  };
}
