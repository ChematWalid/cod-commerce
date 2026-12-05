import { orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OrderExportStatusService } from '../../application/order-export-status.service';
import { OrderExportNotFoundError } from '../../domain/errors';
import type { OrderExportJob } from '../../domain/ports/order-export.port';
import { FakeExportFiles, FakeExportJobs } from '../fakes/in-memory-exports';

const STORE = '4200000000000000001';
const OTHER_STORE = '4200000000000000002';
const ID = '7700000000000000003';

const jobOf = (status: OrderExportJob['status']): OrderExportJob => ({
  id: ID,
  storeId: STORE,
  status,
  format: 'xlsx',
  request: { template: 'everything', query: orderListQuerySchema.parse({}), header: [], script: 'ar' },
  rowCount: status === 'done' ? 812 : 0,
  errorCode: null,
});

const statusOf = (job: OrderExportJob, storeIds: readonly string[], id = ID) => {
  const files = new FakeExportFiles();
  const service = new OrderExportStatusService<string>({
    jobs: new FakeExportJobs([job]),
    files,
    now: () => new Date('2026-12-06T08:00:00.000Z'),
  });
  return { answer: service.status('ctx', storeIds, id), files };
};

describe('the orders export status (D4209)', () => {
  it('answers a done export of a whole store with a fresh download link', async () => {
    // Act
    const { answer, files } = statusOf(jobOf('done'), [STORE]);

    // Assert
    await expect(answer).resolves.toEqual({
      id: ID,
      status: 'done',
      format: 'xlsx',
      rowCount: 812,
      downloadUrl: 'https://bucket.test/signed',
      errorCode: null,
    });
    expect(files.download).toEqual({ name: `orders-${STORE}-2026-12-06`, format: 'xlsx' });
  });

  it('answers a running export without a link', async () => {
    // Act
    const { answer, files } = statusOf(jobOf('running'), [STORE]);

    // Assert
    await expect(answer).resolves.toMatchObject({ status: 'running', downloadUrl: null });
    expect(files.download).toBeUndefined();
  });

  it('answers not found for a store out of reach, an unknown and a malformed id alike', async () => {
    // Act
    const answers = [
      statusOf(jobOf('done'), [OTHER_STORE]).answer,
      statusOf(jobOf('done'), [STORE], '7700000000000000099').answer,
      statusOf(jobOf('done'), [STORE], 'not-an-id').answer,
    ];

    // Assert
    for (const answer of answers) await expect(answer).rejects.toThrow(OrderExportNotFoundError);
  });
});
