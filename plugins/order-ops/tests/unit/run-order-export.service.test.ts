import { CATALOG_IMPORT_JOB_ERROR_CODES, ORDER_EXPORT_MAX_ROWS, orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { RunOrderExportService } from '../../application/run-order-export.service';
import { exportColumnsOf, headerIdsOf, orderExportJobRequestSchema } from '../../domain/order-export';
import type { OrderExportJob } from '../../domain/ports/order-export.port';
import { FakeExportFiles, FakeExportJobs, FakeExportReads, sourceOf } from '../fakes/in-memory-exports';
import { InMemoryOrderOpsMeter } from '../fakes/in-memory-meter';

const STORE = '4200000000000000001';
const ID = '7700000000000000002';
const NOW = new Date('2026-12-05T10:00:00.000Z');

const queued: OrderExportJob = {
  id: ID,
  storeId: STORE,
  status: 'queued',
  format: 'csv',
  request: orderExportJobRequestSchema.parse({
    template: 'accounting',
    query: { storeIds: [STORE], tab: 'ready', limit: 100 },
    header: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
    script: 'fr',
  }),
  rowCount: 0,
  errorCode: null,
  isCallers: false,
};

function runnerOver(rows: number, stored: readonly OrderExportJob[] = [queued]) {
  const reads = new FakeExportReads(
    Array.from({ length: rows }, (_, index) => sourceOf(index)),
    rows,
  );
  const files = new FakeExportFiles();
  const jobs = new FakeExportJobs(stored);
  const recorded: unknown[] = [];
  const meter = new InMemoryOrderOpsMeter();
  const runner = new RunOrderExportService<string>({
    reads,
    files,
    jobs,
    units: { run: (ctx, work) => work(`tx:${ctx}`) },
    activity: { recordExport: (ctx, activity) => Promise.resolve(void recorded.push([ctx, activity])) },
    meter,
    now: () => NOW,
  });
  return { runner, reads, files, jobs, recorded, meter };
}

describe('the queued orders export worker (D4207)', () => {
  it('reads every page of the stored query, writes the stored header and ends the row done with its activity', async () => {
    // Arrange
    const { runner, reads, files, jobs, recorded } = runnerOver(730);

    // Act
    await runner.run('ctx', ID);

    // Assert
    expect(reads.pages).toHaveLength(8);
    expect(files.written?.header).toEqual(queued.request?.header);
    expect(files.written?.rows).toHaveLength(730);
    expect(files.stored).toEqual([{ storeId: STORE, exportId: ID }]);
    expect(jobs.moves).toEqual([`running:${ID}`, `done:${ID}:730:tx:ctx`]);
    expect(recorded).toEqual([
      ['tx:ctx', { exportId: ID, storeId: STORE, template: 'accounting', format: 'csv', rowCount: 730 }],
    ]);
  });

  it('fails the row as too many rows when the query now finds more than one export writes, writing nothing', async () => {
    // Arrange
    const { runner, reads, files, jobs } = runnerOver(ORDER_EXPORT_MAX_ROWS + 150);

    // Act
    await runner.run('ctx', ID);

    // Assert
    expect(reads.pages.length).toBeLessThanOrEqual(ORDER_EXPORT_MAX_ROWS / 100 + 1);
    expect(files.stored).toEqual([]);
    expect(jobs.moves).toEqual([`running:${ID}`, `failed:${ID}:order-ops.export-too-many-rows`]);
  });

  it.each([true, false])('writes the columns the export was asked with, payout included: %s', async (seesPayout) => {
    const columns = [...exportColumnsOf('cash-reconciliation', seesPayout)];
    const request = {
      template: 'cash-reconciliation' as const,
      columns,
      query: orderListQuerySchema.parse({ storeIds: [STORE], limit: 100 }),
      header: [...headerIdsOf(columns)],
      script: 'fr' as const,
    };
    const { runner, files, reads } = runnerOver(0, [{ ...queued, request }]);
    const tracking = { carrierAccountId: null, trackingStatus: 'delivered', payoutState: 'paid' as const };
    reads.page = () =>
      Promise.resolve({ rows: [{ ...sourceOf(1), collect: 900, tracking }], endCursor: null, hasNextPage: false });

    await runner.run('ctx', ID);

    expect(files.written?.header).toEqual(headerIdsOf(columns));
    expect(files.written?.rows[0]).toHaveLength(columns.length);
    expect(files.written?.rows[0]?.includes('paid')).toBe(seesPayout);
  });

  it('leaves a row that is gone or already over alone', async () => {
    // Arrange
    const gone = runnerOver(3, []);
    const over = runnerOver(3, [{ ...queued, status: 'done' }]);

    // Act
    await gone.runner.run('ctx', ID);
    await over.runner.run('ctx', ID);

    // Assert
    expect([gone.jobs.moves, over.jobs.moves, gone.reads.pages, over.reads.pages]).toEqual([[], [], [], []]);
  });

  it('fails the row as refused, reading nothing, when its actor lost a key the export needs', async () => {
    // Arrange
    const { runner, reads, files, jobs } = runnerOver(3);
    reads.stillAllowed = false;

    // Act
    await runner.run('ctx', ID);

    // Assert
    expect([reads.pages, files.stored]).toEqual([[], []]);
    expect(jobs.moves).toEqual([`failed:${ID}:order-ops.list-store-refused`]);
  });

  it('fails a row whose stored request no longer reads', async () => {
    // Arrange
    const { runner, jobs } = runnerOver(3, [{ ...queued, request: null }]);

    // Act
    await runner.run('ctx', ID);

    // Assert
    expect(jobs.moves).toEqual([`failed:${ID}:${CATALOG_IMPORT_JOB_ERROR_CODES.FAILED}`]);
  });

  describe('signals', () => {
    it('counts a finished job done, as a job-mode export with its row bucket', async () => {
      // Arrange
      const { runner, meter } = runnerOver(730);

      // Act
      await runner.run('ctx', ID);

      // Assert
      expect(meter.done).toMatchObject([{ end: { exportId: ID, format: 'csv', mode: 'job' }, rowCount: 730 }]);
      expect(meter.spans[0]).toMatchObject({
        name: 'order-ops.export.write',
        attributes: { kind: 'job', rows: '<=5000' },
      });
    });

    it('counts a job whose filter grew past the cap as too_many_rows and still fails its row', async () => {
      // Arrange
      const { runner, meter, jobs } = runnerOver(ORDER_EXPORT_MAX_ROWS + 150);

      // Act
      await runner.run('ctx', ID);

      // Assert
      expect(meter.ended).toMatchObject([{ outcome: 'too_many_rows', end: { mode: 'job' } }]);
      expect(jobs.moves.at(-1)).toBe(`failed:${ID}:order-ops.export-too-many-rows`);
    });

    it('counts and records nothing for a job that was ended while it ran', async () => {
      // Arrange
      const [written, tooMany] = [runnerOver(3), runnerOver(ORDER_EXPORT_MAX_ROWS + 150)];
      written.jobs.endedMeanwhile = true;
      tooMany.jobs.endedMeanwhile = true;

      // Act
      await written.runner.run('ctx', ID);
      await tooMany.runner.run('ctx', ID);

      // Assert
      expect([written.meter.done, written.meter.ended, written.recorded]).toEqual([[], [], []]);
      expect([tooMany.meter.done, tooMany.meter.ended]).toEqual([[], []]);
    });

    it('counts a job that throws as failed and rethrows so the queue retries', async () => {
      // Arrange
      const { runner, files, meter } = runnerOver(3);
      files.store = () => Promise.reject(new RangeError('disk full'));

      // Act
      const run = runner.run('ctx', ID);

      // Assert
      await expect(run).rejects.toThrow('disk full');
      expect(meter.ended).toMatchObject([{ outcome: 'failed', error: { errorClass: 'RangeError' } }]);
    });
  });
});
