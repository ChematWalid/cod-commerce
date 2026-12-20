import { CATALOG_IMPORT_JOB_ERROR_CODES, QUEUES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { EXPORT_REQUEUE_STALE_MS, EXPORT_RUNNING_STALE_MS } from '../../domain/constants';
import type { DueExportQuery, DueExportRow } from '../../infrastructure/order-export-job.scan';
import { OrderExportReconcileSource } from '../../infrastructure/order-export.reconcile-source';

const NOW = new Date('2026-12-05T10:00:00.000Z');
const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * 60_000);

const LOST: DueExportRow = { id: '91', businessId: '7101', storeId: '11', status: 'queued', updatedAt: minutesAgo(3) };
const STALLED: DueExportRow = {
  id: '92',
  businessId: '7102',
  storeId: '21',
  status: 'running',
  updatedAt: minutesAgo(31),
};

function sourceOver(rows: readonly DueExportRow[]) {
  const asked: DueExportQuery[] = [];
  const writes: string[] = [];
  const source = new OrderExportReconcileSource(
    {
      dueJobs: (query) => {
        asked.push(query);
        return Promise.resolve(rows);
      },
    },
    {
      touch: (scope, id) => Promise.resolve(void writes.push(`touch:${scope.businessId}:${id}`)),
      markFailed: (scope, id, failure) =>
        Promise.resolve(void writes.push(`failed:${scope.businessId}:${id}:${failure.errorCode}`)),
    },
  );
  return { source, asked, writes };
}

describe('the order exports reconcile source (M3)', () => {
  it('asks for queued rows idle 2 minutes and running rows idle 30, and hands them as imports-exports jobs', async () => {
    // Arrange
    const { source, asked } = sourceOver([LOST, STALLED]);

    // Act
    const due = await source.findDue(NOW, 50);

    // Assert
    expect(asked[0]).toMatchObject({
      limit: 50,
      requeueBefore: new Date(NOW.getTime() - EXPORT_REQUEUE_STALE_MS),
      failBefore: new Date(NOW.getTime() - EXPORT_RUNNING_STALE_MS),
    });
    expect(due.map((job) => [job.queue, job.data['jobId'], job.data['kind'], job.attempts])).toEqual([
      ['imports-exports', 'oex-91', 'order-export', 0],
      ['imports-exports', 'oex-92', 'order-export', QUEUES['imports-exports'].attempts],
    ]);
  });

  it('touches re-enqueued rows and fails exhausted ones STALLED, each under its own business', async () => {
    // Arrange
    const { source, writes } = sourceOver([LOST, STALLED]);
    const [lost, stalled] = await source.findDue(NOW, 50);

    // Act
    await source.markEnqueued(lost === undefined ? [] : [lost], NOW);
    await source.markExhausted(stalled === undefined ? [] : [stalled], NOW);

    // Assert
    expect(writes).toEqual(['touch:7101:91', `failed:7102:92:${CATALOG_IMPORT_JOB_ERROR_CODES.STALLED}`]);
  });

  it('pages after the last job of the previous batch', async () => {
    // Arrange
    const { source, asked } = sourceOver([LOST]);
    const [first] = await source.findDue(NOW, 1);

    // Act
    await source.findDue(NOW, 1, first);

    // Assert
    expect(asked[1]?.after).toEqual({ updatedAt: LOST.updatedAt, id: '91' });
  });
});
