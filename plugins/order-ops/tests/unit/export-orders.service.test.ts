import { ORDER_EXPORT_MAX_ROWS, ORDER_LIST_PAGE_MAX, orderListQuerySchema, toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ExportOrdersService, type OrderExportRequest } from '../../application/export-orders.service';
import { OrderExportTooManyRowsError } from '../../domain/errors';
import type { OrderExportSource } from '../../domain/order-export';
import { FakeExportFiles, FakeExportReads, sourceOf } from '../fakes/in-memory-exports';

const STORE = toSnowflake('4200000000000000001');
const NOW = new Date('2026-12-05T10:00:00.000Z');

const requestOf = (overrides: Partial<OrderExportRequest> = {}): OrderExportRequest => ({
  storeId: STORE,
  scope: 'all',
  template: 'delivery-sheet',
  format: 'csv',
  query: orderListQuerySchema.parse({ tab: 'ready', after: 'cursor', limit: '20', storeIds: ['99'] }),
  script: 'fr',
  label: (headerId) => `[${headerId}]`,
  ...overrides,
});

function serviceOver(rows: readonly OrderExportSource[], count = rows.length) {
  const reads = new FakeExportReads(rows, count);
  const files = new FakeExportFiles();
  const recorded: unknown[] = [];
  const service = new ExportOrdersService<string>({
    reads,
    files,
    activity: { recordExport: (_ctx, activity) => Promise.resolve(void recorded.push(activity)) },
    ids: { next: () => '7700000000000000001' },
    now: () => NOW,
  });
  return { service, reads, files, recorded };
}

describe('the orders export (D4209)', () => {
  it('writes every order of the filter in one store, page after page, as a file ready to download', async () => {
    // Arrange
    const rows = Array.from({ length: 230 }, (_, index) => sourceOf(index));
    const { service, reads, files, recorded } = serviceOver(rows);

    // Act
    const view = await service.export('ctx', requestOf());

    // Assert
    expect(reads.pages.map((query) => [query.storeIds, query.limit, query.tab])).toEqual([
      [[STORE], ORDER_LIST_PAGE_MAX, 'ready'],
      [[STORE], ORDER_LIST_PAGE_MAX, 'ready'],
      [[STORE], ORDER_LIST_PAGE_MAX, 'ready'],
    ]);
    expect(reads.pages[0]?.after).toBeUndefined();
    expect(reads.counted).toEqual([{ storeIds: [STORE], cap: ORDER_EXPORT_MAX_ROWS + 1 }]);
    expect(files.written?.header[0]).toBe('[order-ops.export.order-number]');
    expect(files.written?.rows).toHaveLength(230);
    expect(files.stored).toEqual([{ storeId: STORE, exportId: '7700000000000000001' }]);
    expect(files.download).toEqual({ name: `orders-${STORE}-2026-12-05`, format: 'csv' });
    expect(recorded).toEqual([
      { exportId: '7700000000000000001', storeId: STORE, template: 'delivery-sheet', format: 'csv', rowCount: 230 },
    ]);
    expect(view).toEqual({
      id: '7700000000000000001',
      status: 'done',
      format: 'csv',
      rowCount: 230,
      downloadUrl: 'https://bucket.test/signed',
      errorCode: null,
    });
  });

  it('writes this page only: the query cursor and limit kept, nothing counted', async () => {
    // Arrange
    const { service, reads, files } = serviceOver(Array.from({ length: 50 }, (_, index) => sourceOf(index)));

    // Act
    await service.export('ctx', requestOf({ scope: 'page', format: 'xlsx' }));

    // Assert
    expect(reads.pages).toHaveLength(1);
    expect(reads.pages[0]).toMatchObject({ storeIds: [STORE], after: 'cursor', limit: 20 });
    expect(reads.counted).toEqual([]);
    expect(files.written?.rows).toHaveLength(20);
  });

  it('refuses a filter finding more than the most rows an export writes, before reading or writing any', async () => {
    // Arrange
    const { service, reads, files, recorded } = serviceOver([], ORDER_EXPORT_MAX_ROWS + 1);

    // Act
    const started = service.export('ctx', requestOf());

    // Assert
    await expect(started).rejects.toThrow(OrderExportTooManyRowsError);
    expect([reads.pages, files.stored, recorded]).toEqual([[], [], []]);
  });
});
