import { describe, expect, it, vi } from 'vitest';
import { FoundExchangeService } from '../../application/found-exchange.service';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';
import { anOrder, aReturn, NOW, TX, world } from './corrected-returns-world';

const DELIVERED = { status: 'Delivered', deliveredAt: NOW } as const;
const FOUND = { storeId: '2', sentForId: '6', exchangeId: '8' };
const CANCELLED = { status: 'Cancelled', dispatchedAt: null } as const;

function followed(exchange: Partial<ReturnedOrder>, returns: readonly ReturnRecord[], others: ReturnedOrder[] = []) {
  const sentFor = anOrder('6', { exchangeOfOrderId: '5', exchangeCredit: 200, ...exchange });
  const found = world([anOrder('5', DELIVERED), sentFor, ...others], returns);
  const links = { link: vi.fn(() => Promise.resolve()) };
  const journal = { exchangeFound: vi.fn(() => Promise.resolve()) };
  const service = new FoundExchangeService({ orders: found.orders, links, journal }, found.settlement);
  return { ...found, links, journal, follow: () => service.follow(TX, FOUND) };
}

describe('the order made for a found exchange parcel', () => {
  it('takes the place of its cancelled exchange, whose end nobody heard yet, with the same credit', async () => {
    const { follow, locked, links, journal, states, records } = followed(CANCELLED, [aReturn('exchange', 'planned')]);

    await follow();

    expect(locked).toEqual(['5']);
    expect(states()).toEqual([
      ['1', 'void', false],
      ['2', 'planned', false],
    ]);
    expect(records[1]).toMatchObject({ kind: 'exchange', codOrderId: '5', exchangeOrderId: '8' });
    expect(records[1]?.items).toEqual(records[0]?.items);
    expect(links.link).toHaveBeenCalledExactlyOnceWith(TX, {
      ...{ originalId: '5', exchangeId: '8', credit: 200, isCurrent: true },
    });
    expect(journal.exchangeFound).toHaveBeenCalledExactlyOnceWith(TX, expect.objectContaining({ id: '5' }), '8');
  });

  it.each([
    ['the exchange was sent again', {}, [aReturn('exchange', 'planned')], []],
    [
      'the goods already came back',
      CANCELLED,
      [aReturn('exchange', 'void'), aReturn('after-delivery', 'processed', { id: '2' })],
      [],
    ],
    [
      'another exchange holds the goods',
      CANCELLED,
      [aReturn('exchange', 'void'), aReturn('exchange', 'planned', { id: '2', exchangeOrderId: '7' })],
      [anOrder('7', { exchangeOfOrderId: '5', exchangeCredit: 200 })],
    ],
  ] as const)('holds no goods when %s, and is not the current exchange', async (_when, exchange, returns, others) => {
    const { follow, links, records } = followed(exchange, returns, [...others]);

    await follow();

    expect(records.at(-1)).toMatchObject({ state: 'void', conflictAt: null, exchangeOrderId: '8' });
    expect(links.link).toHaveBeenCalledWith(TX, expect.objectContaining({ isCurrent: false }));
  });

  it.each([
    ['came back', 'void', ['8 of 5']],
    ['was delivered', 'open', []],
  ] as const)(
    'once delivered is the current one only if the exchange sent again %s',
    async (_end, sentAgain, named) => {
      const original = anOrder('5', DELIVERED);
      const own = aReturn('exchange', 'void', { id: '2', exchangeOrderId: '8' });
      const returns = [aReturn('exchange', sentAgain), own];
      const delivered = anOrder('8', { ...DELIVERED, exchangeOfOrderId: '5' });
      const { settlement, madeCurrent } = world([original, delivered], returns);

      await settlement.reopenOrFlag(TX, original, returns, own);

      expect(madeCurrent).toEqual(named);
    },
  );

  it('is refused, and nothing is written, for an order that is no exchange', async () => {
    const { follow, links, records } = followed({ exchangeOfOrderId: null }, []);

    await expect(follow()).rejects.toThrow('is no exchange');

    expect([records, links.link.mock.calls]).toEqual([[], []]);
  });
});
