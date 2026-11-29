import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AbandonedCheckoutService, type AbandonedCheckoutPorts } from '../../application/abandoned-checkout.service';
import { AbandonedBodyInvalidError } from '../../domain/abandoned-checkout';
import { ABANDONED_PURGE_BATCH_SIZE, ABANDONED_PURGE_TIMEOUT_MS } from '../../domain/constants';
import { abandonedPurgeTask } from '../../infrastructure/abandoned-purge.task';
import { A_CONTEXT } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const NOW = new Date('2026-11-29T03:45:00Z');
const A_FORM = {
  deviceId: '3f2b8c1e-9d4a-4e6b-8a7c-1d2e3f4a5b6c',
  stopdesk: false,
  orderClient: { name: 'Amina', phone: '0555123456', provinceCode: '16', townOns: '1601' },
  orderItems: [{ variantId: '12', quantity: 1 }],
};

class StoreOverCap extends Error {}

/** Ports that record what they were asked, with `backlog` expired rows in one business. */
function portsWith(steps: string[], backlog = 0, storeOverCap = false): AbandonedCheckoutPorts {
  let left = backlog;
  return {
    writer: {
      upsert: () => {
        steps.push('upsert');
        return Promise.resolve();
      },
    },
    storeBucket: {
      consume: () => {
        steps.push('consumeStore');
        return storeOverCap ? Promise.reject(new StoreOverCap()) : Promise.resolve();
      },
    },
    rows: { list: () => Promise.resolve([]) },
    purge: {
      deleteUpdatedBefore: (_ctx, _businessId, _cutoff, limit) => {
        const batch = Math.min(left, limit);
        left -= batch;
        steps.push(`delete:${String(batch)}`);
        return Promise.resolve(batch);
      },
    },
    businesses: { businessIdsAfter: (_ctx, after) => Promise.resolve(after === undefined ? [SCOPE.businessId] : []) },
    stores: { storeChannelsOf: () => Promise.resolve([]) },
  };
}

describe('the abandoned checkout service (D3422, D3471)', () => {
  it("spends the store's bucket for every valid send before writing, and writes nothing over the cap", async () => {
    // Arrange
    const steps: string[] = [];
    const overCap: string[] = [];

    // Act
    await new AbandonedCheckoutService(portsWith(steps)).upsert(A_CONTEXT, SCOPE, A_FORM, NOW);
    const refused = new AbandonedCheckoutService(portsWith(overCap, 0, true)).upsert(A_CONTEXT, SCOPE, A_FORM, NOW);

    // Assert
    expect(steps).toEqual(['consumeStore', 'upsert']);
    await expect(refused).rejects.toBeInstanceOf(StoreOverCap);
    expect(overCap).toEqual(['consumeStore']);
  });

  it('refuses an invalid body before it spends a store token', async () => {
    // Arrange
    const steps: string[] = [];

    // Act
    const refused = new AbandonedCheckoutService(portsWith(steps)).upsert(A_CONTEXT, SCOPE, {}, NOW);

    // Assert
    await expect(refused).rejects.toBeInstanceOf(AbandonedBodyInvalidError);
    expect(steps).toEqual([]);
  });

  it('purges a backlog in batches until a batch comes back short', async () => {
    // Arrange
    const steps: string[] = [];
    const backlog = ABANDONED_PURGE_BATCH_SIZE * 2 + 3;

    // Act
    const { deleted } = await new AbandonedCheckoutService(portsWith(steps, backlog)).purge(A_CONTEXT, NOW);

    // Assert
    expect(deleted).toBe(backlog);
    const size = String(ABANDONED_PURGE_BATCH_SIZE);
    expect(steps).toEqual([`delete:${size}`, `delete:${size}`, 'delete:3']);
  });

  it('runs the purge task under its timeout, so a long backlog never holds the scheduler', () => {
    // Act
    const { timeout } = abandonedPurgeTask.options;

    // Assert
    expect(timeout).toBe(ABANDONED_PURGE_TIMEOUT_MS);
  });
});
