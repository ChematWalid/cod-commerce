import type { PlatformQueues } from '@cod/plugin-platform-jobs';
import { describe, expect, it } from 'vitest';
import type { ProjectionSkip } from '../../application/projection.service';
import type { StoreScope } from '../../domain/store-scope';
import { type ProjectionRebuilder, ProjectionRebuildJob } from '../../infrastructure/projection-rebuild.job';
import { STORE_A } from '../fakes/fake-storefront';

function setUp(outcome: number | ProjectionSkip = 3) {
  const rebuilt: StoreScope[] = [];
  const rebuilder: ProjectionRebuilder = {
    rebuild: (scope) => {
      rebuilt.push(scope);
      return Promise.resolve(outcome);
    },
  };
  const queues = { define: () => undefined } as unknown as PlatformQueues;
  const job = new ProjectionRebuildJob(queues, rebuilder);
  return { rebuilt, job };
}

const data = { jobId: 'spr-1500000000000000009', ...STORE_A };

describe('ProjectionRebuildJob', () => {
  it('rebuilds the projection of the store it names', async () => {
    // Arrange
    const { rebuilt, job } = setUp();

    // Act
    await job.process(data);

    // Assert
    expect(rebuilt).toEqual([STORE_A]);
  });

  it('ends well for a store that became unavailable: a retry would not change it', async () => {
    // Arrange
    const { job } = setUp('store-unavailable');

    // Act and Assert
    await expect(job.process(data)).resolves.toBeUndefined();
  });

  it('drops a job whose payload is malformed', async () => {
    // Arrange
    const { rebuilt, job } = setUp();

    // Act
    await job.process({ jobId: 'spr-1', businessId: 'x', storeId: '1' });

    // Assert
    expect(rebuilt).toEqual([]);
  });
});
