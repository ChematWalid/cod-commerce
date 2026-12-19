import { CATALOG_IMPORT_JOB_ERROR_CODES, ORDER_EXPORT_MAX_ROWS, orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { RunOrderExportService } from '../../application/run-order-export.service';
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
  request: {
    template: 'accounting',
    query: orderListQuerySchema.parse({ storeIds: [STORE], tab: 'ready', limit: 100 }),
    header: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
    script: 'fr',
  },
  rowCount: 0,
  errorCode: null,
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

  it('fails the row as refused, reading nothing, when its actor no longer sees every order of the store', async () => {
    // Arrange
    const { runner, reads, files, jobs } = runnerOver(3);
    reads.wholeStore = false;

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
