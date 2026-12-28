import {
  type CorrectedParcelEnd,
  type ReturnKind,
  type ReturnState,
  type TenantScope,
  toBusinessId,
} from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { CorrectedReturnsService } from '../../application/corrected-returns.service';
import { ReturnSettlement } from '../../application/return-settlement';
import { isContradicted } from '../../domain/contradiction';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';

const TX: TenantScope = { businessId: toBusinessId('9') };
const NOW = new Date('2026-12-28T12:00:00Z');
const STAFF = { actorId: 11 };
const ITEM = { itemId: '101', productId: '3', variantId: '7', quantity: 2 };

const anOrder = (id: string, facts: Partial<ReturnedOrder> = {}): ReturnedOrder => ({
  id,
  orderId: `v${id}`,
  storeId: '2',
  assigneeId: null,
  status: 'Shipped',
  discountTotal: 0,
  dispatchedAt: NOW,
  deliveredAt: null,
  returnedAt: null,
  lostAt: null,
  exchangeOfOrderId: null,
  items: [{ id: '101', productId: '3', variantId: '7', quantity: 2, label: null, unitPrice: 100 }],
  ...facts,
});
const aReturn = (kind: ReturnKind, state: ReturnState, facts: Partial<ReturnRecord> = {}): ReturnRecord => ({
  id: '1',
  storeId: '2',
  codOrderId: '5',
  kind,
  state,
  parcelId: null,
  exchangeOrderId: kind === 'exchange' ? '6' : null,
  openedAt: state === 'open' || state === 'processed' ? NOW : null,
  openedById: null,
  conflictAt: null,
  items: [ITEM],
  ...facts,
});

function world(orders: readonly ReturnedOrder[], given: readonly ReturnRecord[]) {
  const records = given.map((record) => ({ ...record }));
  const locked: string[] = [];
  const told: string[] = [];
  const tell = (what: string) =>
    vi.fn((_tx: unknown, { id, state }: ReturnRecord) => {
      told.push(`${what} ${id} ${state}`);
      return Promise.resolve();
    });
  const ports = {
    orders: {
      find: (_tx: unknown, _stores: unknown, id: string, options?: { lock?: boolean }) => {
        if (options?.lock === true) locked.push(id);
        return Promise.resolve(orders.find((order) => order.id === id) ?? null);
      },
    },
    returns: {
      ofOrder: (_tx: unknown, id: string) => Promise.resolve(records.filter(({ codOrderId }) => codOrderId === id)),
      insert: (_tx: unknown, draft: object) => {
        const placed = { ...draft, id: String(records.length + 1), conflictAt: null } as ReturnRecord;
        records.push(placed);
        return Promise.resolve(placed);
      },
      change: (_tx: unknown, id: string, from: ReturnState, patch: object) => {
        const found = records.find((record) => record.id === id && record.state === from);
        Object.assign(found ?? {}, patch);
        return Promise.resolve(found !== undefined);
      },
      linesOf: () => Promise.resolve([{ productId: '3', variantId: '7', restockQty: 1, damagedQty: 1, missingQty: 0 }]),
    },
    journal: { moved: tell('moved'), asked: tell('asked'), conflicted: tell('conflict') },
    events: {
      reversed: vi.fn(() => Promise.resolve()),
    },
    signals: { conflicted: () => Promise.resolve(), reversed: () => Promise.resolve() },
    now: () => NOW,
  };
  const settlement = new ReturnSettlement(ports as never);
  const service = new CorrectedReturnsService(ports as never, settlement);
  const states = () => records.map(({ id, state, conflictAt }) => [id, state, conflictAt !== null]);
  return { service, records, states, locked, told, reversed: ports.events.reversed };
}

const correction = (codOrderId: string, to: CorrectedParcelEnd, reverseReturnIds: readonly string[] = []) => ({
  ...{ codOrderId, storeId: '2', to, endId: '700' },
  ...{ reverseReturnIds, staff: STAFF },
});

describe('which returns a corrected end contradicts (D6137)', () => {
  const ends = ['on_the_way', 'delivered', 'returned', 'lost'] as const;
  const against = (record: ReturnRecord, codOrderId: string) =>
    ends.filter((to) => isContradicted(record, { codOrderId, to }));

  it.each([
    ['a parcel that came back', aReturn('undelivered', 'processed'), '5', ['on_the_way', 'delivered', 'lost']],
    ['goods the buyer handed over', aReturn('after-delivery', 'processed'), '5', ['on_the_way', 'lost']],
    ['goods an exchange took from the buyer', aReturn('exchange', 'processed'), '5', ['on_the_way', 'lost']],
    [
      'the goods the corrected exchange took',
      aReturn('exchange', 'processed'),
      '6',
      ['on_the_way', 'returned', 'lost'],
    ],
    ["another order's goods", aReturn('undelivered', 'processed'), '8', []],
  ])('%s', (_case, record, codOrderId, expected) => {
    expect(against(record, codOrderId)).toEqual(expected);
  });
});

describe('the returns of an order whose end is corrected', () => {
  it('names each processed return that never happened, with the units it moved', async () => {
    const { service } = world(
      [anOrder('5')],
      [aReturn('after-delivery', 'processed'), aReturn('after-delivery', 'open', { id: '2' })],
    );

    expect(await service.contradictedBy(TX, correction('5', 'lost'))).toEqual([
      { id: '1', kind: 'after-delivery', restock: 1, damaged: 1, missing: 0 },
    ]);
    expect(await service.contradictedBy(TX, correction('5', 'returned'))).toEqual([]);
  });

  it('locks the original before the exchange', async () => {
    const { service, locked } = world([anOrder('5'), anOrder('6', { exchangeOfOrderId: '5' })], []);

    await service.contradictedBy(TX, correction('6', 'lost'));

    expect(locked).toEqual(['5', '6']);
  });

  it('voids an open return of goods that did not come back, and frees its units', async () => {
    const { service, states, told, reversed } = world([anOrder('5')], [aReturn('undelivered', 'open')]);

    await service.settle(TX, correction('5', 'on_the_way'));

    expect(states()).toEqual([['1', 'void', false]]);
    expect(told).toEqual(['moved 1 void', 'asked 1 void']);
    expect(reversed).not.toHaveBeenCalled();
  });

  it('reverses a processed return a member agreed to undo, once, and tells it', async () => {
    const { service, states, told, reversed } = world([anOrder('5')], [aReturn('undelivered', 'processed')]);

    await service.settle(TX, correction('5', 'on_the_way', ['1']));

    expect(states()).toEqual([['1', 'reversed', false]]);
    expect(told).toEqual(['moved 1 reversed', 'asked 1 reversed']);
    expect(reversed).toHaveBeenCalledExactlyOnceWith(TX, {
      record: expect.objectContaining({ id: '1', state: 'reversed' }) as unknown,
      endId: '700',
      at: NOW,
    });
  });

  it('never reverses one nobody agreed to undo', async () => {
    const { service } = world([anOrder('5')], [aReturn('undelivered', 'processed')]);

    await expect(service.settle(TX, correction('5', 'on_the_way'))).rejects.toThrow('Nobody agreed');
  });

  it.each(['open', 'processed'] as const)('leaves an %s return that is still true as it is', async (state) => {
    const back = anOrder('5', { status: 'Returned', returnedAt: NOW });
    const { service, states, told } = world([back], [aReturn('after-delivery', state)]);

    await service.settle(TX, correction('5', 'returned'));

    expect([states(), told]).toEqual([[['1', state, false]], []]);
  });

  it('warns on an exchange that was placed because the order seemed delivered', async () => {
    const { service, states, told } = world(
      [anOrder('5'), anOrder('6', { exchangeOfOrderId: '5' })],
      [aReturn('exchange', 'planned')],
    );

    await service.settle(TX, correction('5', 'on_the_way'));
    await service.settle(TX, correction('5', 'lost'));

    expect(states()).toEqual([['1', 'planned', true]]);
    expect(told).toEqual(['conflict 1 planned']);
  });
});

describe('the return of an exchange whose own end is corrected', () => {
  const original = anOrder('5', { status: 'Delivered', deliveredAt: NOW });
  const travelling = anOrder('6', { exchangeOfOrderId: '5' });
  const cameBack = { ...travelling, status: 'Returned', returnedAt: NOW } as const;
  const ofParcel = { parcelId: '40' };

  it.each([
    ['on its way', travelling, 'on_the_way', 'open', 'planned'],
    ['back', cameBack, 'returned', 'open', 'void'],
    ['on its way', travelling, 'on_the_way', 'void', 'planned'],
  ] as const)('when it is %s, turns %s into %s', async (...given) => {
    const [, exchange, to, before, after] = given;
    const { service, states } = world([original, exchange], [aReturn('exchange', before, ofParcel)]);

    await service.settle(TX, correction('6', to));

    expect(states()).toEqual([['1', after, false]]);
  });

  it.each([
    ['on its way', travelling, 'on_the_way', 'planned'],
    ['back', cameBack, 'returned', 'void'],
  ] as const)('when it was processed and is %s, reverses it and puts another in its place', async (...given) => {
    const [, exchange, to, after] = given;
    const { service, records, states } = world([original, exchange], [aReturn('exchange', 'processed', ofParcel)]);

    await service.settle(TX, correction('6', to, ['1']));

    expect(states()).toEqual([
      ['1', 'reversed', false],
      ['2', after, false],
    ]);
    expect(records[1]).toMatchObject({ exchangeOrderId: '6', items: [ITEM], openedAt: null });
  });

  it('warns when the units of its original were taken meanwhile', async () => {
    const { service, states } = world(
      [original, travelling],
      [aReturn('exchange', 'void'), aReturn('after-delivery', 'open', { id: '2' })],
    );

    await service.settle(TX, correction('6', 'on_the_way'));

    expect(states()).toEqual([
      ['1', 'void', true],
      ['2', 'open', false],
    ]);
  });

  it('forgets the warning once the exchange did not happen', async () => {
    const { service, states } = world([original, cameBack], [aReturn('exchange', 'void', { conflictAt: NOW })]);

    await service.settle(TX, correction('6', 'returned'));

    expect(states()).toEqual([['1', 'void', false]]);
  });
});

describe('a return that waited for others', () => {
  const original = anOrder('5', { status: 'Delivered', deliveredAt: NOW });
  const waiting = aReturn('exchange', 'void', { conflictAt: NOW });
  const settlementOf = ({ records, states }: ReturnType<typeof world>, exchange: ReturnedOrder) => ({
    states,
    settle: () =>
      new ReturnSettlement({
        orders: { find: () => Promise.resolve(exchange) },
        returns: {
          ofOrder: () => Promise.resolve(records),
          change: (_tx: unknown, id: string, _from: string, patch: object) => {
            Object.assign(records.find((record) => record.id === id) ?? {}, patch);
            return Promise.resolve(true);
          },
        },
        journal: { moved: () => Promise.resolve() },
        now: () => NOW,
      } as never).openWaiting(TX, original),
  });

  it.each([
    ['opens once its exchange is delivered', { deliveredAt: NOW }, 'open'],
    ['is planned while its exchange is on its way', {}, 'planned'],
    ['stays void, without its warning, when its exchange came back', { returnedAt: NOW }, 'void'],
  ])('%s', async (_case, facts, state) => {
    const { states, settle } = settlementOf(world([], [waiting]), anOrder('6', { exchangeOfOrderId: '5', ...facts }));

    await settle();

    expect(states()).toEqual([['1', state, false]]);
  });
});
