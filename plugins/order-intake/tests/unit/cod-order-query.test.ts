import { describe, expect, it } from 'vitest';
import { CodOrderQueryService, type CodOrderListRequest } from '../../application/cod-order-query.service';
import {
  type CodOrderListEntry,
  type CodOrderListQuery,
  CodOrderCursorInvalidError,
  CodOrderFilterInvalidError,
  CodOrderStoreRefusedError,
  decodeCodOrderCursor,
  encodeCodOrderCursor,
} from '../../domain/cod-order-list';
import { COD_ORDER_PAGE_MAX } from '../../domain/constants';
import type { CodOrderListPort } from '../../domain/ports/cod-order-list.port';
import { asOperationContext } from '../../domain/ports/operation-context.port';

const CTX = asOperationContext({});
const BUSINESS = '4100000000000000001';
const STORE = '4200000000000000001';
const OTHER_STORE = '4200000000000000002';
const FOREIGN_STORE = '4300000000000000001';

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
}

const requestWith = (overrides: Partial<CodOrderListRequest> = {}): CodOrderListRequest => ({
  businessId: BUSINESS,
  reachableStoreIds: [STORE, OTHER_STORE],
  visibility: { kind: 'all' },
  ...overrides,
});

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

  it('asks one row more than the page and returns the next cursor only when it came', async () => {
    // Arrange
    const full = new RecordingList(3);
    const short = new RecordingList(2);

    // Act
    const firstPage = await new CodOrderQueryService({ orders: full }).list(CTX, requestWith({ first: 2 }));
    const lastPage = await new CodOrderQueryService({ orders: short }).list(CTX, requestWith({ first: 2 }));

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
    await new CodOrderQueryService({ orders }).list(CTX, requestWith({ first: 10_000 }));

    // Assert
    expect(orders.queries[0]).toEqual({
      businessId: BUSINESS,
      storeIds: [STORE, OTHER_STORE],
      limit: COD_ORDER_PAGE_MAX + 1,
    });
  });

  it('a named store must be reachable, and an unassigned caller reads only its own rows', async () => {
    // Arrange
    const orders = new RecordingList(0);
    const service = new CodOrderQueryService({ orders });
    const visibility = { kind: 'assigned', administratorId: '12' } as const;

    // Act
    await service.list(CTX, requestWith({ storeId: OTHER_STORE, status: 'Pending', visibility }));
    const foreign = service.list(CTX, requestWith({ storeId: FOREIGN_STORE }));

    // Assert
    expect(orders.queries[0]).toMatchObject({ storeIds: [OTHER_STORE], status: 'Pending', assigneeId: '12' });
    await expect(foreign).rejects.toThrow(CodOrderStoreRefusedError);
    expect(orders.queries).toHaveLength(1);
  });

  it('refuses an unknown status and reads nothing for a caller with no reachable store', async () => {
    // Arrange
    const orders = new RecordingList(1);
    const service = new CodOrderQueryService({ orders });

    // Act
    const unknownStatus = service.list(CTX, requestWith({ status: 'Shipped' }));
    const noStores = await service.list(CTX, requestWith({ reachableStoreIds: [] }));

    // Assert
    await expect(unknownStatus).rejects.toThrow(CodOrderFilterInvalidError);
    expect(noStores).toEqual({ items: [], nextCursor: null });
    expect(orders.queries).toHaveLength(0);
  });
});
