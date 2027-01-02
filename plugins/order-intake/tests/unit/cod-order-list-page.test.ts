import { orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CodOrderQueryService } from '../../application/cod-order-query.service';
import {
  type CodOrderListEntry,
  type CodOrderListQuery,
  CodOrderStoreRefusedError,
  StockWarningsRefusedError,
  decodeCodOrderCursor,
} from '../../domain/cod-order-list';
import type { CodOrderCaller, CodOrderStoreChannel } from '../../domain/cod-order-reach';
import type { CodOrderListPort } from '../../domain/ports/cod-order-list.port';
import { asOperationContext } from '../../domain/ports/operation-context.port';

const CTX = asOperationContext({});
const NOW = new Date('2026-12-05T12:00:00.000Z');
const BUSINESS = '4100000000000000001';
const STORE = '4200000000000000001';
const OTHER_STORE = '4200000000000000002';
const FOREIGN_STORE = '4300000000000000001';
const ADMINISTRATOR = '12';
const STORES: readonly CodOrderStoreChannel[] = [
  { storeId: STORE, channelId: '2' },
  { storeId: OTHER_STORE, channelId: '3' },
];

const entryOf = (id: number): CodOrderListEntry => ({
  item: { id: String(id) } as CodOrderListEntry['item'],
  cursor: { at: '2026-11-29T10:00:00.123456Z', id: String(id) },
});

/** A list port over rows `1..size`, newest = highest id, keyset by id alone; records every query. */
class KeysetList implements CodOrderListPort {
  readonly queries: CodOrderListQuery[] = [];
  constructor(private readonly size: number) {}

  list(_ctx: unknown, query: CodOrderListQuery): Promise<readonly CodOrderListEntry[]> {
    this.queries.push(query);
    const ids = Array.from({ length: this.size }, (_, index) => this.size - index);
    const after = query.after === undefined ? Infinity : Number(query.after.id);
    const before = query.before === undefined ? -Infinity : Number(query.before.id);
    const window = ids.filter((id) => id < after && id > before);
    const rows = query.before === undefined ? window.slice(0, query.limit) : window.slice(-query.limit);
    return Promise.resolve(rows.map(entryOf));
  }

  countUpTo(_ctx: unknown, query: CodOrderListQuery): Promise<number> {
    this.queries.push(query);
    return Promise.resolve(Math.min(this.size, query.limit));
  }
}

const caller: CodOrderCaller = {
  businessId: BUSINESS,
  reachableStoreIds: [STORE, OTHER_STORE],
  viewChannelIds: ['2', '3'],
  viewAllChannelIds: ['2'],
  administratorId: ADMINISTRATOR,
};

const serviceOver = (orders: CodOrderListPort): CodOrderQueryService =>
  new CodOrderQueryService({ orders, stores: { storeChannelsOf: () => Promise.resolve(STORES) } });

const pageOf = (orders: CodOrderListPort, query: unknown) =>
  serviceOver(orders).page(CTX, { caller, query: orderListQuerySchema.parse(query), now: NOW });

const idsOf = (page: { items: readonly { id: string }[] }): string[] => page.items.map((item) => item.id);

describe('the filtered order list pages (D4201)', () => {
  it('walks forward with after and back with before, newest first, flagging each side', async () => {
    // Arrange
    const orders = new KeysetList(5);

    // Act
    const first = await pageOf(orders, { limit: 2 });
    const second = await pageOf(orders, { limit: 2, after: first.pageInfo.endCursor ?? '' });
    const last = await pageOf(orders, { limit: 2, after: second.pageInfo.endCursor ?? '' });
    const back = await pageOf(orders, { limit: 2, before: last.pageInfo.startCursor ?? '' });
    const top = await pageOf(orders, { limit: 2, before: back.pageInfo.startCursor ?? '' });

    // Assert
    expect([idsOf(first), idsOf(second), idsOf(last), idsOf(back), idsOf(top)]).toEqual([
      ['5', '4'],
      ['3', '2'],
      ['1'],
      ['3', '2'],
      ['5', '4'],
    ]);
    expect(first.pageInfo).toMatchObject({ hasNextPage: true, hasPreviousPage: false });
    expect(second.pageInfo).toMatchObject({ hasNextPage: true, hasPreviousPage: true });
    expect(last.pageInfo).toMatchObject({ hasNextPage: false, hasPreviousPage: true });
    expect(back.pageInfo).toMatchObject({ hasNextPage: true, hasPreviousPage: true });
    expect(top.pageInfo).toMatchObject({ hasNextPage: true, hasPreviousPage: false });
    expect(decodeCodOrderCursor(top.pageInfo.startCursor ?? '').id).toBe('5');
    expect(decodeCodOrderCursor(top.pageInfo.endCursor ?? '').id).toBe('4');
  });

  it('asks one row more than the page, and probes the other side only when a cursor was given', async () => {
    // Arrange
    const orders = new KeysetList(5);

    // Act
    await pageOf(orders, {});
    const before = await pageOf(orders, {
      limit: 2,
      before: (await pageOf(orders, { limit: 1 })).pageInfo.endCursor ?? '',
    });

    // Assert
    expect(orders.queries[0]?.limit).toBe(21);
    expect(orders.queries).toHaveLength(4);
    expect(orders.queries[3]).toMatchObject({ after: { id: '5' }, limit: 1 });
    expect(before.items).toEqual([]);
    expect(before.pageInfo).toEqual({ startCursor: null, endCursor: null, hasNextPage: true, hasPreviousPage: false });
  });

  it('narrows the scope to the named stores, each keeping its own reach', async () => {
    // Arrange
    const orders = new KeysetList(0);

    // Act
    await pageOf(orders, { storeIds: [OTHER_STORE] });
    await pageOf(orders, { storeIds: [STORE, OTHER_STORE], tab: 'to-confirm', assignee: 'me' });

    // Assert
    const assigned = { storeIds: [OTHER_STORE], administratorId: ADMINISTRATOR };
    expect(orders.queries[0]?.scope).toEqual({ allStoreIds: [], assigned });
    expect(orders.queries[1]).toMatchObject({
      businessId: BUSINESS,
      scope: { allStoreIds: [STORE], assigned },
      filter: { statuses: ['Pending'], assigneeId: ADMINISTRATOR },
    });
  });

  it('looks for short orders only in the stores where the caller may see stock warnings', async () => {
    const orders = new KeysetList(0);
    const seeing = { ...caller, stockWarningChannelIds: ['3', '9'] };

    await serviceOver(orders).page(CTX, { caller: seeing, query: { stock: 'short' }, now: NOW });
    await serviceOver(orders).countUpTo(CTX, { caller: seeing, query: { stock: 'short' }, now: NOW }, 5);

    const assigned = { storeIds: [OTHER_STORE], administratorId: ADMINISTRATOR };
    for (const query of orders.queries) {
      expect(query).toMatchObject({
        scope: { allStoreIds: [], assigned },
        filter: { shortInStores: [OTHER_STORE] },
      });
    }
    expect(orders.queries).toHaveLength(2);
  });

  it.each([
    ['holds the stock warnings key nowhere', undefined, undefined],
    ['names a store where they lack it', ['3'], [STORE]],
  ])('refuses the short filter to a caller who %s, in the list and the export', async (_who, channelIds, storeIds) => {
    const orders = new KeysetList(3);
    const query = orderListQuerySchema.parse({ stock: 'short', storeIds });
    const request = { caller: { ...caller, stockWarningChannelIds: channelIds }, query, now: NOW };

    await expect(serviceOver(orders).page(CTX, request)).rejects.toThrow(StockWarningsRefusedError);
    await expect(serviceOver(orders).countUpTo(CTX, request, 5)).rejects.toThrow(StockWarningsRefusedError);
    expect(orders.queries).toHaveLength(0);
  });

  it('refuses a named foreign store even beside a reachable one, and reads nothing', async () => {
    // Arrange
    const orders = new KeysetList(3);

    // Act
    const mixed = pageOf(orders, { storeIds: [STORE, FOREIGN_STORE] });

    // Assert
    await expect(mixed).rejects.toThrow(CodOrderStoreRefusedError);
    expect(orders.queries).toHaveLength(0);
  });
});

describe('the filtered order list count (D4209)', () => {
  const countOf = (orders: CodOrderListPort, query: unknown, cap: number) =>
    serviceOver(orders).countUpTo(CTX, { caller, query: orderListQuerySchema.parse(query), now: NOW }, cap);

  it('counts the filtered rows within the reach, no further than the cap, ignoring the page cursor', async () => {
    // Arrange
    const orders = new KeysetList(30);
    const after = (await pageOf(orders, { limit: 1 })).pageInfo.endCursor ?? '';

    // Act
    const counted = await countOf(orders, { storeIds: [STORE], tab: 'ready', after, limit: 5 }, 21);

    // Assert
    expect(counted).toBe(21);
    expect(orders.queries.at(-1)).toEqual({
      businessId: BUSINESS,
      scope: { allStoreIds: [STORE] },
      filter: expect.objectContaining({ statuses: ['Confirmed'] }) as unknown,
      limit: 21,
    });
  });

  it('refuses a foreign store like the list', async () => {
    // Arrange
    const orders = new KeysetList(3);

    // Act
    const counted = countOf(orders, { storeIds: [FOREIGN_STORE] }, 10);

    // Assert
    await expect(counted).rejects.toThrow(CodOrderStoreRefusedError);
  });
});
