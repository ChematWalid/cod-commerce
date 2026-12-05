import { orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OrderListService } from '../../application/order-list.service';
import type { OrderListPage, OrderListPort, OrderTabCounts } from '../../domain/ports/order-list.port';

const COUNTS: OrderTabCounts = {
  all: { count: 12, capped: false },
  'to-confirm': { count: 5, capped: false },
  callbacks: { count: 2, capped: false },
  ready: { count: 1000, capped: true },
};

const PAGE: OrderListPage = {
  items: [{ id: '101' }],
  pageInfo: { startCursor: 's', endCursor: 'e', hasNextPage: true, hasPreviousPage: false },
};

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
    const answer = await new OrderListService(list).list('ctx', query);

    // Assert
    expect(answer).toEqual({ ...PAGE, totalCount: { tab: 'ready', count: 1000, capped: true } });
  });

  it('counts every order when no tab is named, as the list then shows every state', async () => {
    // Act
    const answer = await new OrderListService(fakeList()).list('ctx', {});

    // Assert
    expect(answer.totalCount).toEqual({ tab: 'all', count: 12, capped: false });
  });

  it('gives a filtered list no total and never reads the counts for it', async () => {
    // Arrange
    const list = fakeList();

    // Act
    const answer = await new OrderListService(list).list('ctx', { tab: 'to-confirm', wilayaCodes: ['16'] });

    // Assert
    expect(answer.totalCount).toBeNull();
    expect(list.asked).toEqual(['page:ctx']);
  });

  it('answers the tab counts in tab order, each named', async () => {
    // Act
    const counts = await new OrderListService(fakeList()).counts(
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
});
