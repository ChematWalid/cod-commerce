import { describe, expect, it } from 'vitest';
import { CodOrderQueryService, type CodOrderListRequest } from '../../application/cod-order-query.service';
import {
  type CodOrderListEntry,
  type CodOrderListQuery,
  CodOrderCursorInvalidError,
  CodOrderStoreRefusedError,
  decodeCodOrderCursor,
  encodeCodOrderCursor,
} from '../../domain/cod-order-list';
import { CodOrderFilterInvalidError } from '../../domain/cod-order-list-filter';
import { COD_ORDER_PAGE_MAX } from '../../domain/constants';
import type { CodOrderCaller, CodOrderStoreChannel } from '../../domain/cod-order-reach';
import type { CodOrderListPort } from '../../domain/ports/cod-order-list.port';
import type { CodOrderStoreChannelsPort } from '../../domain/ports/cod-order-store-channels.port';
import { asOperationContext } from '../../domain/ports/operation-context.port';

const CTX = asOperationContext({});
const BUSINESS = '4100000000000000001';
const STORE = '4200000000000000001';
const OTHER_STORE = '4200000000000000002';
const FOREIGN_STORE = '4300000000000000001';
const STORE_CHANNEL = '2';
const OTHER_CHANNEL = '3';
const ADMINISTRATOR = '12';
const STORES: readonly CodOrderStoreChannel[] = [
  { storeId: STORE, channelId: STORE_CHANNEL },
  { storeId: OTHER_STORE, channelId: OTHER_CHANNEL },
];

/** The business's stores, as tenancy maps them onto channels. */
const storeChannels: CodOrderStoreChannelsPort = { storeChannelsOf: () => Promise.resolve(STORES) };

const entryOf = (id: string): CodOrderListEntry => ({
  item: { id } as CodOrderListEntry['item'],
  cursor: { at: '2026-11-29T10:00:00.123456Z', id },
});

/** A list port that records each query and answers `rows` entries. */
class RecordingList implements CodOrderListPort {
  readonly queries: CodOrderListQuery[] = [];
  constructor(private readonly rows: number) {}

  list(_ctx: unknown, query: CodOrderListQuery): Promise<readonly CodOrderListEntry[]> {
    this.queries.push(query);
    const count = Math.min(this.rows, query.limit);
    return Promise.resolve(Array.from({ length: count }, (_, index) => entryOf(String(index + 1))));
  }

  countUpTo(_ctx: unknown, query: CodOrderListQuery): Promise<number> {
    this.queries.push(query);
    return Promise.resolve(Math.min(this.rows, query.limit));
  }
}

/** An owner-like caller: `orders.view` and `orders.view-all` on both stores. */
const callerWith = (overrides: Partial<CodOrderCaller> = {}): CodOrderCaller => ({
  businessId: BUSINESS,
  reachableStoreIds: [STORE, OTHER_STORE],
  viewChannelIds: [STORE_CHANNEL, OTHER_CHANNEL],
  viewAllChannelIds: [STORE_CHANNEL, OTHER_CHANNEL],
  administratorId: ADMINISTRATOR,
  ...overrides,
});

const requestWith = (overrides: Partial<CodOrderListRequest> = {}): CodOrderListRequest => ({
  caller: callerWith(),
  ...overrides,
});

const serviceOver = (orders: CodOrderListPort): CodOrderQueryService =>
  new CodOrderQueryService({ orders, stores: storeChannels });

describe('the merchant cod_order list (D3419)', () => {
  it('a cursor round-trips and a foreign text is refused', () => {
    // Arrange
    const cursor = { at: '2026-11-29T10:00:00.123456Z', id: '7300000000000000001' };
    const notJson = Buffer.from('nope', 'utf8').toString('base64url');
    const badId = Buffer.from(JSON.stringify([cursor.at, '01']), 'utf8').toString('base64url');
    const millisOnly = Buffer.from(JSON.stringify(['2026-11-29T10:00:00.123Z', '1']), 'utf8').toString('base64url');

    // Act
    const decoded = decodeCodOrderCursor(encodeCodOrderCursor(cursor));

    // Assert
    expect(decoded).toEqual(cursor);
    expect(() => decodeCodOrderCursor(notJson)).toThrow(CodOrderCursorInvalidError);
    expect(() => decodeCodOrderCursor(badId)).toThrow(CodOrderCursorInvalidError);
    expect(() => decodeCodOrderCursor(millisOnly)).toThrow(CodOrderCursorInvalidError);
    expect(() => decodeCodOrderCursor('%%%')).toThrow(CodOrderCursorInvalidError);
  });

  it.each([
    ['February 30th', '2026-02-30T00:00:00.000000Z'],
    ['year 0000', '0000-01-01T00:00:00.000000Z'],
    ['month 13', '2026-13-01T00:00:00.000000Z'],
    ['hour 24', '2026-11-29T24:00:00.000000Z'],
  ])('a cursor naming a date Postgres refuses (%s) is invalid', (_case, at) => {
    // Arrange
    const text = Buffer.from(JSON.stringify([at, '1']), 'utf8').toString('base64url');

    // Act
    const decode = (): unknown => decodeCodOrderCursor(text);

    // Assert
    expect(decode).toThrow(CodOrderCursorInvalidError);
  });

  it('asks one row more than the page and returns the next cursor only when it came', async () => {
    // Arrange
    const full = new RecordingList(3);
    const short = new RecordingList(2);

    // Act
    const firstPage = await serviceOver(full).list(CTX, requestWith({ first: 2 }));
    const lastPage = await serviceOver(short).list(CTX, requestWith({ first: 2 }));

    // Assert
    expect(full.queries[0]?.limit).toBe(3);
    expect(firstPage.items.map((item) => item.id)).toEqual(['1', '2']);
    expect(firstPage.nextCursor).not.toBeNull();
    expect(decodeCodOrderCursor(firstPage.nextCursor ?? '').id).toBe('2');
    expect(lastPage.nextCursor).toBeNull();
  });

  it('caps the page size and reads every reachable store when none is named', async () => {
    // Arrange
    const orders = new RecordingList(0);

    // Act
    await serviceOver(orders).list(CTX, requestWith({ first: 10_000 }));

    // Assert
    expect(orders.queries[0]).toEqual({
      businessId: BUSINESS,
      scope: { allStoreIds: [STORE, OTHER_STORE] },
      filter: {},
      limit: COD_ORDER_PAGE_MAX + 1,
    });
  });

  it('a named store must be reachable, and a caller without view-all reads only its own rows', async () => {
    // Arrange
    const orders = new RecordingList(0);
    const service = serviceOver(orders);
    const viewOnly = callerWith({ viewAllChannelIds: [] });

    // Act
    await service.list(CTX, requestWith({ caller: viewOnly, storeId: OTHER_STORE, status: 'Pending' }));
    const foreign = service.list(CTX, requestWith({ storeId: FOREIGN_STORE }));

    // Assert
    expect(orders.queries[0]).toMatchObject({
      scope: { allStoreIds: [], assigned: { storeIds: [OTHER_STORE], administratorId: ADMINISTRATOR } },
      filter: { statuses: ['Pending'] },
    });
    await expect(foreign).rejects.toThrow(CodOrderStoreRefusedError);
    expect(orders.queries).toHaveLength(1);
  });

  it('orders.view held on one store never opens another reachable store', async () => {
    // Arrange
    const orders = new RecordingList(0);
    const service = serviceOver(orders);
    const caller = callerWith({ viewChannelIds: [STORE_CHANNEL], viewAllChannelIds: [STORE_CHANNEL] });

    // Act
    const named = service.list(CTX, requestWith({ caller, storeId: OTHER_STORE }));
    await service.list(CTX, requestWith({ caller }));

    // Assert
    await expect(named).rejects.toThrow(CodOrderStoreRefusedError);
    expect(orders.queries).toEqual([expect.objectContaining({ scope: { allStoreIds: [STORE] } })]);
  });

  it('orders.view-all widens only the stores whose channel grants it', async () => {
    // Arrange
    const orders = new RecordingList(0);
    const caller = callerWith({ viewAllChannelIds: [STORE_CHANNEL] });

    // Act
    await serviceOver(orders).list(CTX, requestWith({ caller }));
    await serviceOver(orders).list(CTX, requestWith({ caller, storeId: OTHER_STORE }));

    // Assert
    const assigned = { storeIds: [OTHER_STORE], administratorId: ADMINISTRATOR };
    expect(orders.queries.map((query) => query.scope)).toEqual([
      { allStoreIds: [STORE], assigned },
      { allStoreIds: [], assigned },
    ]);
  });

  it('refuses an unknown status and reads nothing for a caller with no reachable store or row', async () => {
    // Arrange
    const orders = new RecordingList(1);
    const service = serviceOver(orders);

    // Act
    const unknownStatus = service.list(CTX, requestWith({ status: 'Lost' }));
    const noStores = await service.list(CTX, requestWith({ caller: callerWith({ reachableStoreIds: [] }) }));
    const nobody = callerWith({ viewAllChannelIds: [], administratorId: undefined });
    const noAssignee = await service.list(CTX, requestWith({ caller: nobody }));

    // Assert
    await expect(unknownStatus).rejects.toThrow(CodOrderFilterInvalidError);
    expect(noStores).toEqual({ items: [], nextCursor: null });
    expect(noAssignee).toEqual({ items: [], nextCursor: null });
    expect(orders.queries).toHaveLength(0);
  });
});
