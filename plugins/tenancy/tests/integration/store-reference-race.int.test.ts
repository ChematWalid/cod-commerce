import { describe, expect, it, vi } from 'vitest';
import { TENANT_STORES } from '../../application/tokens';
import type { TenantStoresPort } from '../../domain/ports/tenant-stores.port';
import { UPDATE_STORE } from './admin-api-operations';
import { useStoreApi } from './store-api-harness';

const REFERENCES = { defaultCarrierId: '7', defaultDeliveryFeeGroupId: '8' } as const;

describe('a store save beside the delete of a record it defaults to', () => {
  const api = useStoreApi(1019);

  it('does not write back the defaults a delete cleared between its read and its write', async () => {
    // Arrange: the clear commits on another connection right after the save read the store
    const { id } = api.alpha.store;
    await api.asAlpha();
    await api.rows().update({ id }, REFERENCES);
    const stores = api.server.app.get<TenantStoresPort>(TENANT_STORES);
    const read = stores.find.bind(stores);
    const spy = vi.spyOn(stores, 'find').mockImplementationOnce(async (...args) => {
      const store = await read(...args);
      await api.rows().update({ id }, { defaultCarrierId: null, defaultDeliveryFeeGroupId: null });
      return store;
    });

    // Act: the form resends the defaults it was loaded with
    const answer = await api.adminClient.query<{ updateStore: object }>(UPDATE_STORE, {
      id,
      input: { ...REFERENCES, description: 'saved' },
    });
    spy.mockRestore();

    // Assert: neither the row nor the answer holds them
    expect(answer.updateStore).toMatchObject({ defaultCarrierId: null, defaultDeliveryFeeGroupId: null });
    expect(await api.rows().findOneByOrFail({ id })).toMatchObject({
      description: 'saved',
      defaultCarrierId: null,
      defaultDeliveryFeeGroupId: null,
    });
  });
});
