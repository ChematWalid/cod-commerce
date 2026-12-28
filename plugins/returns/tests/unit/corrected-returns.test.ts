import { describe, expect, it } from 'vitest';
import { ReturnSettlement } from '../../application/return-settlement';
import { isContradicted } from '../../domain/contradiction';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';
import { anOrder, aReturn, correction, ITEM, NOW, TX, world } from './corrected-returns-world';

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
    const { service, states, told, reversed, stock } = world([anOrder('5')], [aReturn('undelivered', 'open')]);

    await service.settle(TX, correction('5', 'on_the_way'));

    expect(states()).toEqual([['1', 'void', false]]);
    expect(told).toEqual(['moved 1 void', 'asked 1 void']);
    expect(reversed).not.toHaveBeenCalled();
    expect(stock).not.toHaveBeenCalled();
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

  it('takes the stock of every return it reverses back at once, after everything else is written', async () => {
    const delivered = anOrder('5', { status: 'Delivered', deliveredAt: NOW });
    const returns = ['1', '2'].map((id) => aReturn('after-delivery', 'processed', { id }));
    const { service, told, stock } = world([delivered], returns);
    const written: string[] = [];
    stock.mockImplementation(() => {
      written.push(...told);
      return Promise.resolve();
    });

    await service.settle(TX, correction('5', 'on_the_way', ['1', '2']));

    const ofOrder = { codOrderId: '5', storeId: '2', endId: '700', at: NOW };
    expect(stock).toHaveBeenCalledExactlyOnceWith(TX, [
      { returnId: '1', ...ofOrder },
      { returnId: '2', ...ofOrder },
    ]);
    expect(written).toEqual(told);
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

  it.each(['planned', 'open'] as const)('forgets that warning on its %s return once delivered again', async (state) => {
    const flagged = aReturn('exchange', state, { conflictAt: NOW });
    const delivered = { status: 'Delivered', deliveredAt: NOW } as const;
    const corrected = world([anOrder('5', delivered)], [flagged]);
    const told = world([anOrder('5', delivered)], [flagged]);

    await corrected.service.settle(TX, correction('5', 'delivered'));
    await told.opening.deliveredAgain(TX, { codOrderId: '5', storeId: '2' });

    expect([corrected.states(), told.states()]).toEqual([[['1', state, false]], [['1', state, false]]]);
  });

  it('keeps that warning when the delivery it hears of was corrected since', async () => {
    const { opening, states } = world([anOrder('5')], [aReturn('exchange', 'planned', { conflictAt: NOW })]);

    await opening.deliveredAgain(TX, { codOrderId: '5', storeId: '2' });

    expect(states()).toEqual([['1', 'planned', true]]);
  });

  it('locks no order whose delivery ends no warning', async () => {
    const { opening, locked } = world([anOrder('5')], [aReturn('exchange', 'planned')]);

    await opening.deliveredAgain(TX, { codOrderId: '5', storeId: '2' });

    expect(locked).toEqual([]);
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

describe('the return of an exchange marked Delivered by hand whose parcel then ends', () => {
  const original = anOrder('5', { status: 'Delivered', deliveredAt: NOW });
  const ended = { codOrderId: '6', storeId: '2', parcelId: '40', at: NOW };
  const marked = { status: 'Delivered', exchangeOfOrderId: '5' } as const;
  const ends = [
    ['back', { returnedAt: NOW }],
    ['lost', { lostAt: NOW }],
  ] as const;

  it.each(ends)('is given up once when the parcel is %s, and frees the original', async (_case, end) => {
    const { opening, records, states, told } = world(
      [original, anOrder('6', { ...marked, ...end })],
      [aReturn('exchange', 'open')],
    );

    await opening.openExchange(TX, ended);
    await opening.openExchange(TX, ended);

    expect(states()).toEqual([['1', 'void', false]]);
    expect(records[0]?.openedAt).toBeNull();
    expect(told).toEqual(['moved 1 void']);
  });

  it.each(ends)('stays processed when the parcel is %s', async (_case, end) => {
    const { opening, states, told } = world(
      [original, anOrder('6', { ...marked, ...end })],
      [aReturn('exchange', 'processed')],
    );

    await opening.openExchange(TX, ended);

    expect([states(), told]).toEqual([[['1', 'processed', false]], []]);
  });

  it('opens what waited for it', async () => {
    const waiting = aReturn('exchange', 'void', { id: '2', exchangeOrderId: '7', conflictAt: NOW });
    const { opening, states } = world(
      [original, anOrder('6', { ...marked, returnedAt: NOW }), anOrder('7', { ...marked, deliveredAt: NOW })],
      [aReturn('exchange', 'open'), waiting],
    );

    await opening.openExchange(TX, ended);

    expect(states()).toEqual([
      ['1', 'void', false],
      ['2', 'open', false],
    ]);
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
