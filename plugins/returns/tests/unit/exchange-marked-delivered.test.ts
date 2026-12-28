import { describe, expect, it } from 'vitest';
import { anOrder, aReturn, correction, NOW, TX, world } from './corrected-returns-world';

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

  it('opens again when that end is corrected and the order stayed Delivered', async () => {
    const { service, records, states, told } = world(
      [original, anOrder('6', marked)],
      [aReturn('exchange', 'void', { parcelId: '40' })],
    );

    await service.settle(TX, correction('6', 'on_the_way'));

    expect(states()).toEqual([['1', 'open', false]]);
    expect(records[0]).toMatchObject({ openedAt: NOW, parcelId: '40' });
    expect(told).toEqual(['moved 1 open']);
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
