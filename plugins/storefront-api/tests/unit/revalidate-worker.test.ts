import type { PlatformQueues } from '@cod/plugin-platform-jobs';
import { describe, expect, it, vi } from 'vitest';
import type { StorefrontRevalidation } from '../../application/storefront-revalidation.service';
import { StorefrontRevalidateWorker } from '../../infrastructure/storefront-revalidate.worker';
import { STORE_A } from '../fakes/fake-storefront';

const ABOVE_THE_LARGEST_ID = '9999999999999999999';

describe('StorefrontRevalidateWorker', () => {
  it.each([
    ['sends tags the storefront accepts', STORE_A.storeId, 1],
    ['drops a job with an id no row can have', ABOVE_THE_LARGEST_ID, 0],
  ])('%s', async (_label, id, sent) => {
    // Arrange
    const revalidate = vi.fn(() => Promise.resolve());
    const worker = new StorefrontRevalidateWorker(
      {} as PlatformQueues,
      { revalidate } as unknown as StorefrontRevalidation,
    );

    // Act
    await worker.process({ jobId: 'sr-1', storeId: STORE_A.storeId, tags: [`store:${id}`] });

    // Assert
    expect(revalidate).toHaveBeenCalledTimes(sent);
  });
});
