import {
  type CorrectedParcelEnd,
  type ReturnKind,
  type ReturnState,
  type TenantScope,
  toBusinessId,
} from '@cod/shared';
import { vi } from 'vitest';
import { CorrectedReturnsService } from '../../application/corrected-returns.service';
import { OpenReturnService } from '../../application/open-return.service';
import { ReturnSettlement } from '../../application/return-settlement';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';

export const TX: TenantScope = { businessId: toBusinessId('9') };
export const NOW = new Date('2026-12-28T12:00:00Z');
const STAFF = { actorId: 11 };
export const ITEM = {
  ...{ itemId: '101', componentId: null, productId: '3', variantId: '7' },
  ...{ quantity: 2, refusedQuantity: 0 },
};

export const anOrder = (id: string, facts: Partial<ReturnedOrder> = {}): ReturnedOrder => ({
  id,
  orderId: `v${id}`,
  createdAt: NOW,
  storeId: '2',
  assigneeId: null,
  status: 'Shipped',
  ...{ total: 600, shippingPrice: 400, exchangeCredit: null, acceptedTotal: null, returnedCash: null },
  ...{ endId: null, acceptanceId: null, acceptanceVersion: null, payoutState: null },
  dispatchedAt: NOW,
  deliveredAt: null,
  returnedAt: null,
  lostAt: null,
  exchangeOfOrderId: null,
  items: [
    {
      ...{ id: '101', itemId: '101', componentId: null, productId: '3', variantId: '7', quantity: 2 },
      ...{ label: null, pack: null, total: 200, acceptedQuantity: null },
    },
  ],
  ...facts,
});
export const aReturn = (kind: ReturnKind, state: ReturnState, facts: Partial<ReturnRecord> = {}): ReturnRecord => ({
  id: '1',
  storeId: '2',
  codOrderId: '5',
  kind,
  state,
  parcelId: null,
  exchangeOrderId: kind === 'exchange' ? '6' : null,
  openedAt: state === 'open' || state === 'processed' ? NOW : null,
  openedById: null,
  processedAt: state === 'processed' || state === 'reversed' ? NOW : null,
  conflictAt: null,
  items: [ITEM],
  ...facts,
});

export function world(orders: readonly ReturnedOrder[], given: readonly ReturnRecord[]) {
  const records = given.map((record) => ({ ...record }));
  const locked: string[] = [];
  const told: string[] = [];
  const standingChanged: string[] = [];
  const madeCurrent: string[] = [];
  const tell = (what: string) =>
    vi.fn((_tx: unknown, { id, state }: ReturnRecord) => {
      told.push(`${what} ${id} ${state}`);
      return Promise.resolve();
    });
  const ports = {
    orders: {
      run: (_ctx: unknown, _permission: unknown, work: (caller: object) => Promise<unknown>) =>
        work({ scope: TX, storeIds: ['2'] }),
      actorOf: () => Promise.resolve(STAFF.actorId),
      find: (_tx: unknown, _stores: unknown, id: string, options?: { lock?: boolean }) => {
        if (options?.lock === true) locked.push(id);
        return Promise.resolve(orders.find((order) => order.id === id) ?? null);
      },
      isExchange: (_tx: unknown, _storeId: string, id: string) =>
        Promise.resolve(orders.some((order) => order.id === id && order.exchangeOfOrderId !== null)),
    },
    returns: {
      find: (_tx: unknown, id: string) =>
        Promise.resolve(structuredClone(records.find((record) => record.id === id) ?? null)),
      ofOrder: (_tx: unknown, id: string) =>
        Promise.resolve(structuredClone(records.filter(({ codOrderId }) => codOrderId === id))),
      insert: (_tx: unknown, draft: object) => {
        const placed = {
          ...draft,
          id: String(records.length + 1),
          processedAt: null,
          conflictAt: null,
        } as ReturnRecord;
        records.push(placed);
        return Promise.resolve(structuredClone(placed));
      },
      change: (_tx: unknown, id: string, from: ReturnState, patch: object) => {
        const found = records.find((record) => record.id === id && record.state === from);
        Object.assign(found ?? {}, patch);
        return Promise.resolve(found !== undefined);
      },
      clearRefused: () => Promise.resolve(),
      linesOf: () =>
        Promise.resolve([
          { productId: '3', variantId: '7', restockQty: 1, damagedQty: 1, missingQty: 0, isPaidFirst: false },
        ]),
    },
    journal: { moved: tell('moved'), asked: tell('asked'), conflicted: tell('conflict') },
    events: {
      reversed: vi.fn(() => Promise.resolve()),
      standingChanged: (_tx: unknown, { id }: ReturnRecord) => {
        standingChanged.push(id);
        return Promise.resolve();
      },
    },
    stock: { reversed: vi.fn(() => Promise.resolve()) },
    signals: { openFailed: () => undefined, conflicted: () => Promise.resolve(), reversed: () => Promise.resolve() },
    links: {
      makeCurrent: (_tx: unknown, { originalId, exchangeId }: { originalId: string; exchangeId: string }) => {
        madeCurrent.push(`${exchangeId} of ${originalId}`);
        return Promise.resolve();
      },
    },
    now: () => NOW,
  };
  const settlement = new ReturnSettlement(ports as never);
  const service = new CorrectedReturnsService(ports, settlement);
  const opening = new OpenReturnService(ports as never, settlement);
  const states = () => records.map(({ id, state, conflictAt }) => [id, state, conflictAt !== null]);
  return {
    orders: ports.orders,
    settlement,
    service,
    opening,
    records,
    states,
    locked,
    told,
    standingChanged,
    madeCurrent,
    reversed: ports.events.reversed,
    stock: ports.stock.reversed,
  };
}

export const correction = (codOrderId: string, to: CorrectedParcelEnd, reverseReturnIds: readonly string[] = []) => ({
  ...{ codOrderId, storeId: '2', to, endId: '700' },
  ...{ reverseReturnIds, staff: STAFF },
});
