import { asOperationContext, type StoreChangedEvent, type TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId, toStoreId } from '@cod/shared';
import { In } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { RETURNS_IN_PROGRESS } from '../../domain/constants';
import { ArchivedStoreHook } from '../../infrastructure/archived-store.hook';

const ctx = asOperationContext({});
const archived: StoreChangedEvent = { businessId: toBusinessId('7'), storeId: toStoreId('11'), change: 'status' };

const hookWith = (open: number) => {
  const count = vi.fn(() => Promise.resolve(open));
  const repositories = { for: () => ({ count }) } as unknown as TenantRepositoryFactory;
  return { count, hook: new ArchivedStoreHook({ register: vi.fn() }, repositories) };
};

describe('archiving a store with returns', () => {
  it('is refused while one is planned or open, and the refusal says what to do', async () => {
    const { count, hook } = hookWith(1);

    await expect(hook.storeChanged(ctx, archived)).rejects.toMatchObject({
      code: 'returns.store-has-open-returns',
      message: expect.stringContaining('returns page') as string,
    });
    expect(count).toHaveBeenCalledWith(expect.objectContaining({ businessId: '7' }), {
      storeId: '11',
      state: In([...RETURNS_IN_PROGRESS]),
    });
  });

  it('goes on once none is, and no other change of a store asks', async () => {
    await expect(hookWith(0).hook.storeChanged(ctx, archived)).resolves.toBeUndefined();
    await expect(hookWith(1).hook.storeChanged(ctx, { ...archived, change: 'settings' })).resolves.toBeUndefined();
  });
});
