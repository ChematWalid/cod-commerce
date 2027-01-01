import { toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { anOrder, aReturn, correction, ITEM, NOW, TX, world } from './corrected-returns-world';

const DELIVERED = { status: 'Delivered', deliveredAt: NOW } as const;
const original = anOrder('5', DELIVERED);
const found = anOrder('6', { ...DELIVERED, exchangeOfOrderId: '5' });
const lost = anOrder('6', { status: 'Returned', lostAt: NOW, exchangeOfOrderId: '5' });
const chosen = [{ itemId: toSnowflake('101'), quantity: 1 }];

describe('telling that a return no longer holds its goods, or does again', () => {
  it('names the return staff cancelled and the one that waited for its goods', async () => {
    const { opening, states, standingChanged } = world(
      [original, found],
      [aReturn('exchange', 'void', { conflictAt: NOW }), aReturn('after-delivery', 'open', { id: '2' })],
    );

    await opening.cancel(TX, '2');

    expect(states()).toEqual([
      ['1', 'open', false],
      ['2', 'void', false],
    ]);
    expect(standingChanged).toEqual(['2', '1']);
  });

  it('names a planned return whose failed exchange was settled by a request, and what waited for it', async () => {
    const second = anOrder('7', { ...DELIVERED, exchangeOfOrderId: '5' });
    const waiting = aReturn('exchange', 'void', { id: '2', exchangeOrderId: '7', conflictAt: NOW });
    const { opening, standingChanged } = world([original, lost, second], [aReturn('exchange', 'planned'), waiting]);

    await expect(opening.open(TX as never, '5', chosen)).rejects.toMatchObject({ code: expect.any(String) as string });

    expect(standingChanged).toEqual(['1', '2']);
  });

  it('is silent when a planned return opens: it held its goods before', async () => {
    const { opening, standingChanged } = world(
      [original, found],
      [aReturn('exchange', 'planned', { items: [{ ...ITEM, quantity: 1 }] })],
    );

    await opening.openExchange(TX, { codOrderId: '6', storeId: '2', parcelId: null, at: NOW });

    expect(standingChanged).toEqual([]);
  });

  it('names an open return given up when the parcel of its exchange is lost after all, once', async () => {
    const { opening, standingChanged } = world([original, lost], [aReturn('exchange', 'open')]);
    const ended = { codOrderId: '6', storeId: '2', parcelId: null, at: NOW };

    await opening.openExchange(TX, ended);
    await opening.openExchange(TX, ended);

    expect(standingChanged).toEqual(['1']);
  });

  it('names the return staff open on goods that a found exchange had taken', async () => {
    const { opening, standingChanged } = world([original, found], [aReturn('exchange', 'void')]);

    await opening.open(TX, '5', chosen);

    expect(standingChanged).toEqual(['2']);
  });

  it('names a return flagged because its goods are taken, once', async () => {
    const { opening, states, standingChanged } = world(
      [original, found],
      [aReturn('exchange', 'void'), aReturn('after-delivery', 'open', { id: '2' })],
    );
    const ended = { codOrderId: '6', storeId: '2', parcelId: null, at: NOW };

    await opening.openExchange(TX, ended);
    await opening.openExchange(TX, ended);

    expect(states()[0]).toEqual(['1', 'void', true]);
    expect(standingChanged).toEqual(['1']);
  });

  it('names a void return planned again when the end of its exchange is corrected', async () => {
    const onItsWay = anOrder('6', { exchangeOfOrderId: '5' });
    const { service, states, standingChanged } = world([original, onItsWay], [aReturn('exchange', 'void')]);

    await service.settle(TX, correction('6', 'on_the_way'));

    expect(states()).toEqual([['1', 'planned', false]]);
    expect(standingChanged).toEqual(['1']);
  });
});
