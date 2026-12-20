import { orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OrderListService } from '../../application/order-list.service';
import type {
  OrderListPage,
  OrderListPort,
  OrderListStandings,
  OrderTabCounts,
} from '../../domain/ports/order-list.port';
import { InMemoryOrderOpsMeter } from '../fakes/in-memory-meter';

const COUNTS: OrderTabCounts = {
  all: { count: 12, capped: false },
  'to-confirm': { count: 5, capped: false },
  callbacks: { count: 2, capped: false },
  ready: { count: 1000, capped: true },
};

const PAGE: OrderListPage = {
  items: [{ id: '101', phoneE164: '+213555000101' }],
  pageInfo: { startCursor: 's', endCursor: 'e', hasNextPage: true, hasPreviousPage: false },
};

const NO_STANDINGS: OrderListStandings<string> = { of: () => Promise.resolve(new Map()) };

/** A list port answering {@link PAGE} and {@link COUNTS}, recording the queries it is asked. */
function fakeList(): OrderListPort<string> & { readonly asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    page: (ctx) => {
      asked.push(`page:${ctx}`);
      return Promise.resolve(PAGE);
    },
    counts: (ctx) => {
      asked.push(`counts:${ctx}`);
      return Promise.resolve(COUNTS);
    },
    reachOf: () => 'all',
  };
}

describe('the orders list service', () => {
  it('gives an unfiltered tab its count as the total, cursors and stores included', async () => {
    // Arrange
    const list = fakeList();
    const query = orderListQuerySchema.parse({
      tab: 'ready',
      storeIds: ['7'],
      after: 'c',
      limit: 20,
      excludedStatuses: [],
    });

    // Act
    const answer = await new OrderListService(list, new InMemoryOrderOpsMeter(), NO_STANDINGS).list('ctx', query);

    // Assert
    expect(answer).toEqual({
      ...PAGE,
      items: [{ ...PAGE.items[0], standing: null }],
      totalCount: { tab: 'ready', count: 1000, capped: true },
    });
  });

  it('counts every order when no tab is named, as the list then shows every state', async () => {
    // Act
    const answer = await new OrderListService(fakeList(), new InMemoryOrderOpsMeter(), NO_STANDINGS).list('ctx', {});

    // Assert
    expect(answer.totalCount).toEqual({ tab: 'all', count: 12, capped: false });
  });

  it('gives a filtered list no total and never reads the counts for it', async () => {
    // Arrange
    const list = fakeList();

    // Act
    const answer = await new OrderListService(list, new InMemoryOrderOpsMeter(), NO_STANDINGS).list('ctx', {
      tab: 'to-confirm',
      wilayaCodes: ['16'],
    });

    // Assert
    expect(answer.totalCount).toBeNull();
    expect(list.asked).toEqual(['page:ctx']);
  });

  it('answers the tab counts in tab order, each named', async () => {
    // Act
    const counts = await new OrderListService(fakeList(), new InMemoryOrderOpsMeter(), NO_STANDINGS).counts(
      'ctx',
      orderListQuerySchema.parse({ storeIds: ['7'] }),
    );

    // Assert
    expect(counts).toEqual([
      { tab: 'all', count: 12, capped: false },
      { tab: 'to-confirm', count: 5, capped: false },
      { tab: 'callbacks', count: 2, capped: false },
      { tab: 'ready', count: 1000, capped: true },
    ]);
  });

  it.each([
    [undefined, 'none'],
    ['#12', 'exact'],
    ['0555123456', 'exact'],
    ['Amine Benali', 'fuzzy'],
  ] as const)('times a page read for search %s as %s, in a span of the same labels', async (q, search) => {
    // Arrange
    const meter = new InMemoryOrderOpsMeter();
    const service = new OrderListService(fakeList(), meter, NO_STANDINGS);

    // Act
    await service.list('ctx', orderListQuerySchema.parse(q === undefined ? {} : { q }));

    // Assert
    const labels = { kind: 'list', search, reach: 'all' };
    expect(meter.lists).toMatchObject([{ labels }]);
    expect(meter.spans).toEqual([{ name: 'order-ops.list', attributes: labels }]);
  });

  it('times the counts read as kind counts and still records a read that was refused', async () => {
    // Arrange
    const meter = new InMemoryOrderOpsMeter();
    const refusing = { ...fakeList(), counts: () => Promise.reject(new Error('refused')) };
    const service = new OrderListService(refusing, meter, NO_STANDINGS);

    // Act
    const read = service.counts('ctx', {});

    // Assert
    await expect(read).rejects.toThrow('refused');
    expect(meter.lists).toMatchObject([{ labels: { kind: 'counts', search: 'none', reach: 'all' } }]);
  });

  it("gives each row its buyer's standing, one read for the page, and none to a phone the viewer may not learn", async () => {
    // Arrange
    const asked: (readonly string[])[] = [];
    const standings: OrderListStandings<string> = {
      of: (_ctx, phones) => {
        asked.push(phones);
        return Promise.resolve(new Map([['+213555000101', { isBanned: true, banReason: 'abusive' as const }]]));
      },
    };
    const list = {
      ...fakeList(),
      page: () =>
        Promise.resolve({
          ...PAGE,
          items: [
            { id: '101', phoneE164: '+213555000101' },
            { id: '102', phoneE164: '+213555000102' },
          ],
        }),
    };

    // Act
    const answer = await new OrderListService(list, new InMemoryOrderOpsMeter(), standings).list('ctx', {});

    // Assert
    expect(asked).toEqual([['+213555000101', '+213555000102']]);
    expect(answer.items.map((row) => row['standing'])).toEqual([{ isBanned: true, banReason: 'abusive' }, null]);
  });
});
