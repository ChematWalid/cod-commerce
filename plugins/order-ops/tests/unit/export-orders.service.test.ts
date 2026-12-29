import {
  ORDER_EXPORT_MAX_ROWS,
  ORDER_EXPORT_SYNC_MAX_ROWS,
  ORDER_LIST_PAGE_MAX,
  orderListQuerySchema,
  toSnowflake,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ExportOrdersService, type OrderExportRequest } from '../../application/export-orders.service';
import { OrderExportTooManyRowsError } from '../../domain/errors';
import { exportColumnsOf, type OrderExportSource, templateColumnsOf } from '../../domain/order-export';
import { FakeExportFiles, FakeExportJobs, FakeExportReads, sourceOf } from '../fakes/in-memory-exports';
import { InMemoryOrderOpsMeter } from '../fakes/in-memory-meter';

const STORE = toSnowflake('4200000000000000001');
const NOW = new Date('2026-12-05T10:00:00.000Z');

const requestOf = (overrides: Partial<OrderExportRequest> = {}): OrderExportRequest => ({
  storeId: STORE,
  scope: 'all',
  template: 'delivery-sheet',
  columns: templateColumnsOf('delivery-sheet'),
  format: 'csv',
  query: orderListQuerySchema.parse({ tab: 'ready', after: 'cursor', limit: '20', storeIds: ['99'] }),
  script: 'fr',
  label: (headerId) => `[${headerId}]`,
  ...overrides,
});

function serviceOver(rows: readonly OrderExportSource[], count = rows.length) {
  const reads = new FakeExportReads(rows, count);
  const files = new FakeExportFiles();
  const jobs = new FakeExportJobs();
  const recorded: unknown[] = [];
  const enqueued: unknown[] = [];
  const meter = new InMemoryOrderOpsMeter();
  const service = new ExportOrdersService<string>({
    reads,
    files,
    jobs,
    units: { run: (ctx, work) => work(`tx:${ctx}`) },
    queue: { enqueue: (_ctx, ref) => Promise.resolve(void enqueued.push(ref)) },
    activity: { recordExport: (ctx, activity) => Promise.resolve(void recorded.push([ctx, activity])) },
    ids: { next: () => '7700000000000000001' },
    meter,
    now: () => NOW,
  });
  return { service, reads, files, jobs, recorded, enqueued, meter };
}

describe('the orders export (D4209)', () => {
  it('writes every order of the filter in one store, page after page, as a file ready to download', async () => {
    // Arrange
    const rows = Array.from({ length: 230 }, (_, index) => sourceOf(index));
    const { service, reads, files, jobs, recorded } = serviceOver(rows);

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
    expect(jobs.moves).toEqual(['create:done:tx:ctx']);
    expect(jobs.created[0]).toMatchObject({ storeId: STORE, format: 'csv', rowCount: 230, request: { script: 'fr' } });
    expect(recorded).toEqual([
      [
        'tx:ctx',
        { exportId: '7700000000000000001', storeId: STORE, template: 'delivery-sheet', format: 'csv', rowCount: 230 },
      ],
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

  it('writes this page only: the ids it shows, re-read in the store without the cursor, nothing counted', async () => {
    // Arrange
    const { service, reads, files } = serviceOver(Array.from({ length: 50 }, (_, index) => sourceOf(index)));
    const query = orderListQuerySchema.parse({ tab: 'ready', after: 'cursor', limit: '20', ids: ['31', '32'] });

    // Act
    await service.export('ctx', requestOf({ scope: 'page', format: 'xlsx', query }));

    // Assert
    expect(reads.pages).toHaveLength(1);
    expect(reads.pages[0]).toMatchObject({ storeIds: [STORE], ids: ['31', '32'], limit: ORDER_LIST_PAGE_MAX });
    expect(reads.pages[0]?.after).toBeUndefined();
    expect(reads.counted).toEqual([]);
    expect(files.written?.rows).toHaveLength(50);
  });

  it('refuses a filter finding more than the most rows an export writes, before reading or writing any', async () => {
    // Arrange
    const { service, reads, files, jobs, recorded } = serviceOver([], ORDER_EXPORT_MAX_ROWS + 1);

    // Act
    const started = service.export('ctx', requestOf());

    // Assert
    await expect(started).rejects.toThrow(OrderExportTooManyRowsError);
    expect([reads.pages, files.stored, jobs.moves, recorded]).toEqual([[], [], [], []]);
  });

  it('queues a filter finding more orders than a request writes: the row commits first, then the worker gets it', async () => {
    // Arrange
    const { service, reads, files, jobs, recorded, enqueued } = serviceOver([], ORDER_EXPORT_SYNC_MAX_ROWS + 1);

    // Act
    const view = await service.export('ctx', requestOf({ format: 'xlsx' }));

    // Assert
    expect(view).toEqual({
      id: '7700000000000000001',
      status: 'queued',
      format: 'xlsx',
      rowCount: 0,
      downloadUrl: null,
      errorCode: null,
    });
    expect([reads.pages, files.stored, recorded]).toEqual([[], [], []]);
    expect(jobs.moves).toEqual(['create:queued:tx:ctx']);
    expect(jobs.created[0]?.request).toMatchObject({
      template: 'delivery-sheet',
      header: expect.arrayContaining(['[order-ops.export.phone]']) as unknown,
      query: { storeIds: [STORE], tab: 'ready', limit: ORDER_LIST_PAGE_MAX },
    });
    expect(enqueued).toEqual([{ storeId: STORE, exportId: '7700000000000000001' }]);
  });

  it('writes no payout column for a requester who may not see it, header and cells alike', async () => {
    const tracking = { carrierAccountId: null, trackingStatus: 'delivered', payoutState: 'paid' as const };
    const { service, files, jobs } = serviceOver([{ ...sourceOf(1), collect: 900, tracking }]);
    const columns = exportColumnsOf('cash-reconciliation', false);

    await service.export('ctx', requestOf({ template: 'cash-reconciliation', columns }));

    expect(files.written?.header).not.toContain('[order-ops.export.payout-state]');
    expect(files.written?.rows[0]).not.toContain('paid');
    expect(files.written?.rows[0]).toHaveLength(columns.length);
    expect(jobs.created[0]?.request.columns).toEqual(columns);
  });

  describe('signals', () => {
    it('counts a request-time export done with its duration, row bucket and span', async () => {
      // Arrange
      const { service, meter } = serviceOver(Array.from({ length: 230 }, (_, index) => sourceOf(index)));

      // Act
      await service.export('ctx', requestOf());

      // Assert
      expect(meter.done).toMatchObject([
        { end: { exportId: '7700000000000000001', format: 'csv', mode: 'sync' }, rowCount: 230 },
      ]);
      expect(meter.spans).toEqual([
        { name: 'order-ops.export.write', attributes: { kind: 'sync', format: 'csv', rows: '<=500' } },
      ]);
    });

    it('counts a filter over the cap as too_many_rows, not failed', async () => {
      // Arrange
      const { service, meter } = serviceOver([], ORDER_EXPORT_MAX_ROWS + 1);

      // Act
      await service.export('ctx', requestOf()).catch(() => undefined);

      // Assert
      expect(meter.ended).toMatchObject([
        {
          outcome: 'too_many_rows',
          error: { code: 'order-ops.export-too-many-rows', errorClass: 'OrderExportTooManyRowsError' },
        },
      ]);
      expect(meter.done).toEqual([]);
    });

    it('counts an export whose file cannot be written as failed with the error class, and rethrows', async () => {
      // Arrange
      const { service, files, meter } = serviceOver(Array.from({ length: 3 }, (_, index) => sourceOf(index)));
      files.store = () => Promise.reject(new TypeError('bucket down'));

      // Act
      const started = service.export('ctx', requestOf());

      // Assert
      await expect(started).rejects.toThrow('bucket down');
      expect(meter.ended).toMatchObject([{ outcome: 'failed', error: { code: 'unknown', errorClass: 'TypeError' } }]);
    });

    it('tells the meter a large export was queued, once the worker has it', async () => {
      // Arrange
      const { service, meter } = serviceOver([], ORDER_EXPORT_SYNC_MAX_ROWS + 1);

      // Act
      await service.export('ctx', requestOf());

      // Assert
      expect(meter.queued).toEqual(['7700000000000000001']);
      expect(meter.done).toEqual([]);
    });
  });
});
